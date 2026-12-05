"""Mandi price ingestion from data.gov.in / AGMARKNET with pagination, retries, resumability, and strict provenance."""

from __future__ import annotations

import json
import logging
import os
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import httpx

from data_pipeline.manifest import DatasetManifest, compute_file_sha256, write_manifest

logger = logging.getLogger("bharatfarm.mandi_ingestion")

DATA_GOV_MANDI_URL = "https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070"


def get_data_gov_api_key(explicit_key: Optional[str] = None) -> str:
    """Resolve canonical DATA_GOV_IN_API_KEY, falling back to deprecated DATA_GOV_API_KEY."""
    if explicit_key and explicit_key.strip():
        return explicit_key.strip()
    canonical = os.environ.get("DATA_GOV_IN_API_KEY", "").strip()
    if canonical:
        return canonical
    deprecated = os.environ.get("DATA_GOV_API_KEY", "").strip()
    if deprecated:
        logger.warning("DATA_GOV_API_KEY is deprecated; please use DATA_GOV_IN_API_KEY.")
        return deprecated
    return ""


def _safe_float(val: Any) -> Optional[float]:
    if val is None or val == "":
        return None
    try:
        f = float(val)
        return f if f >= 0 else None
    except (TypeError, ValueError):
        return None


def normalize_mandi_record(raw: Dict[str, Any], fetched_at: str) -> Optional[Dict[str, Any]]:
    """Normalize a raw data.gov.in mandi record into the canonical schema."""
    state = str(raw.get("state") or "").strip()
    district = str(raw.get("district") or "").strip()
    market = str(raw.get("market") or "").strip()
    commodity = str(raw.get("commodity") or "").strip()
    arrival_date = str(raw.get("arrival_date") or "").strip()
    modal_price = _safe_float(raw.get("modal_price") or raw.get("modal_price_inr_per_quintal"))

    if not (state and district and market and commodity and arrival_date and modal_price is not None and modal_price > 0):
        return None

    # Normalize DD/MM/YYYY to YYYY-MM-DD if needed
    if "/" in arrival_date and len(arrival_date.split("/")) == 3:
        parts = arrival_date.split("/")
        if len(parts[0]) == 2 and len(parts[2]) == 4:
            arrival_date = f"{parts[2]}-{parts[1].zfill(2)}-{parts[0].zfill(2)}"

    variety = str(raw.get("variety") or "").strip() or None
    grade = str(raw.get("grade") or "").strip() or None

    return {
        "state": state,
        "district": district,
        "market": market,
        "commodity": commodity,
        "variety": variety,
        "grade": grade,
        "arrival_date": arrival_date,
        "min_price_inr_per_quintal": _safe_float(raw.get("min_price") or raw.get("min_price_inr_per_quintal")),
        "max_price_inr_per_quintal": _safe_float(raw.get("max_price") or raw.get("max_price_inr_per_quintal")),
        "modal_price_inr_per_quintal": modal_price,
        "arrivals_quantity": _safe_float(raw.get("arrivals_quantity")),
        "arrivals_unit": str(raw.get("arrivals_unit")).strip() if raw.get("arrivals_unit") else None,
        "source": "data.gov.in/agmarknet",
        "source_record_id": str(raw.get("id") or "") or None,
        "fetched_at": fetched_at,
    }


def _dedup_key(rec: Dict[str, Any]) -> Tuple[str, ...]:
    return (
        rec["state"].lower(),
        rec["district"].lower(),
        rec["market"].lower(),
        rec["commodity"].lower(),
        (rec.get("variety") or "").lower(),
        (rec.get("grade") or "").lower(),
        rec["arrival_date"],
    )


def ingest_mandi_from_datagov(
    output_dir: Path,
    api_key: Optional[str] = None,
    state: Optional[str] = None,
    district: Optional[str] = None,
    market: Optional[str] = None,
    commodity: Optional[str] = None,
    variety: Optional[str] = None,
    grade: Optional[str] = None,
    limit: int = 100,
    max_pages: int = 20,
    resume: bool = False,
    timeout_sec: float = 10.0,
    max_retries: int = 3,
) -> DatasetManifest:
    key = get_data_gov_api_key(api_key)
    manifest_path = output_dir / "manifests" / "mandi_datagov_manifest.json"
    checkpoint_path = output_dir / "raw" / "mandi" / "checkpoint.json"

    if not key:
        manifest = DatasetManifest(
            dataset_id="mandi_datagov_agmarknet",
            source_url=DATA_GOV_MANDI_URL,
            publisher="Ministry of Agriculture & Farmers Welfare / data.gov.in",
            coverage_period="N/A",
            geographic_coverage=state or "India",
            schema_name="mandi_price.schema.json",
            license="Government Open Data License - India",
            known_limitations=["DATA_GOV_IN_API_KEY not configured; cannot fetch live AGMARKNET records."],
            download_status="BLOCKED_BY_ACCESS",
            error_detail="Missing DATA_GOV_IN_API_KEY",
        )
        write_manifest(manifest, manifest_path)
        return manifest

    offset = 0
    if resume and checkpoint_path.exists():
        try:
            ckpt = json.loads(checkpoint_path.read_text(encoding="utf-8"))
            offset = int(ckpt.get("next_offset", 0))
        except Exception:
            offset = 0

    all_raw: List[Dict[str, Any]] = []
    normalized: List[Dict[str, Any]] = []
    seen_keys = set()
    rejected_count = 0
    fetched_at = datetime.now(timezone.utc).isoformat()

    try:
        with httpx.Client(timeout=timeout_sec) as client:
            for page in range(max_pages):
                params: Dict[str, Any] = {
                    "api-key": key,
                    "format": "json",
                    "limit": limit,
                    "offset": offset,
                }
                if state:
                    params["filters[state]"] = state
                if district:
                    params["filters[district]"] = district
                if market:
                    params["filters[market]"] = market
                if commodity:
                    params["filters[commodity]"] = commodity
                if variety:
                    params["filters[variety]"] = variety
                if grade:
                    params["filters[grade]"] = grade

                payload = None
                last_exc: Optional[Exception] = None
                for attempt in range(max_retries):
                    try:
                        resp = client.get(DATA_GOV_MANDI_URL, params=params)
                        if resp.status_code == 429:
                            time.sleep(min(2 ** attempt, 8))
                            continue
                        resp.raise_for_status()
                        payload = resp.json()
                        break
                    except Exception as exc:
                        last_exc = exc
                        if attempt < max_retries - 1:
                            time.sleep(min(0.5 * (2 ** attempt), 4))

                if payload is None:
                    raise last_exc or RuntimeError("Failed to fetch mandi page")

                records = payload.get("records", [])
                if not records:
                    break

                all_raw.extend(records)
                for raw_rec in records:
                    norm = normalize_mandi_record(raw_rec, fetched_at)
                    if norm is None:
                        rejected_count += 1
                        continue
                    k = _dedup_key(norm)
                    if k not in seen_keys:
                        seen_keys.add(k)
                        normalized.append(norm)

                offset += len(records)
                checkpoint_path.parent.mkdir(parents=True, exist_ok=True)
                checkpoint_path.write_text(json.dumps({"next_offset": offset, "updated_at": fetched_at}), encoding="utf-8")

                if len(records) < limit:
                    break

        ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        raw_path = output_dir / "raw" / "mandi" / f"mandi_datagov_{ts}.json"
        raw_path.parent.mkdir(parents=True, exist_ok=True)
        raw_path.write_text(json.dumps(all_raw, indent=2), encoding="utf-8")

        proc_path = output_dir / "processed" / "mandi" / f"mandi_normalized_{ts}.json"
        proc_path.parent.mkdir(parents=True, exist_ok=True)
        proc_path.write_text(json.dumps(normalized, indent=2), encoding="utf-8")

        manifest = DatasetManifest(
            dataset_id="mandi_datagov_agmarknet",
            source_url=DATA_GOV_MANDI_URL,
            publisher="Ministry of Agriculture & Farmers Welfare / data.gov.in",
            coverage_period="daily_snapshot",
            geographic_coverage=state or "India",
            schema_name="mandi_price.schema.json",
            license="Government Open Data License - India",
            file_checksum=compute_file_sha256(raw_path),
            record_count=len(all_raw),
            known_limitations=[
                "Daily snapshot from data.gov.in; historical depth requires scheduled accumulation.",
                f"Normalized={len(normalized)}, Rejected={rejected_count}.",
            ],
            download_status="SUCCESS" if normalized else "PARTIAL",
        )
        write_manifest(manifest, manifest_path)
        return manifest
    except Exception as exc:
        logger.error("Mandi ingestion failed: %s", exc)
        manifest = DatasetManifest(
            dataset_id="mandi_datagov_agmarknet",
            source_url=DATA_GOV_MANDI_URL,
            publisher="Ministry of Agriculture & Farmers Welfare / data.gov.in",
            coverage_period="N/A",
            geographic_coverage=state or "India",
            schema_name="mandi_price.schema.json",
            license="Government Open Data License - India",
            known_limitations=["API request failed; no synthetic mandi data generated."],
            download_status="BLOCKED_BY_ACCESS",
            error_detail=str(exc),
        )
        write_manifest(manifest, manifest_path)
        return manifest
