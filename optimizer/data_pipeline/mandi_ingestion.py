"""Mandi price ingestion from data.gov.in / AGMARKNET with strict provenance and no synthetic fallback."""

from __future__ import annotations

import logging
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx

from data_pipeline.manifest import DatasetManifest, compute_file_sha256, write_manifest

logger = logging.getLogger("bharatfarm.mandi_ingestion")

DATA_GOV_MANDI_URL = "https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070"


def ingest_mandi_from_datagov(
    output_dir: Path,
    api_key: Optional[str] = None,
    state: Optional[str] = None,
    commodity: Optional[str] = None,
    limit: int = 100,
    timeout_sec: float = 10.0,
) -> DatasetManifest:
    key = (api_key or os.environ.get("DATA_GOV_API_KEY", "")).strip()
    manifest_path = output_dir / "manifests" / "mandi_datagov_manifest.json"

    if not key:
        manifest = DatasetManifest(
            dataset_id="mandi_datagov_agmarknet",
            source_url=DATA_GOV_MANDI_URL,
            publisher="Ministry of Agriculture & Farmers Welfare / data.gov.in",
            coverage_period="N/A",
            geographic_coverage=state or "India",
            schema_name="mandi_price.schema.json",
            license="Government Open Data License - India",
            known_limitations=["DATA_GOV_API_KEY not configured; cannot fetch live AGMARKNET records."],
            download_status="BLOCKED_BY_ACCESS",
            error_detail="Missing DATA_GOV_API_KEY",
        )
        write_manifest(manifest, manifest_path)
        return manifest

    params: Dict[str, Any] = {"api-key": key, "format": "json", "limit": limit}
    if state:
        params["filters[state]"] = state
    if commodity:
        params["filters[commodity]"] = commodity

    try:
        with httpx.Client(timeout=timeout_sec) as client:
            resp = client.get(DATA_GOV_MANDI_URL, params=params)
            resp.raise_for_status()
            payload = resp.json()
        records = payload.get("records", [])
        raw_path = output_dir / "raw" / f"mandi_datagov_{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}.json"
        raw_path.parent.mkdir(parents=True, exist_ok=True)
        import json
        with open(raw_path, "w", encoding="utf-8") as f:
            json.dump(records, f, indent=2)

        manifest = DatasetManifest(
            dataset_id="mandi_datagov_agmarknet",
            source_url=DATA_GOV_MANDI_URL,
            publisher="Ministry of Agriculture & Farmers Welfare / data.gov.in",
            coverage_period="daily_snapshot",
            geographic_coverage=state or "India",
            schema_name="mandi_price.schema.json",
            license="Government Open Data License - India",
            file_checksum=compute_file_sha256(raw_path),
            record_count=len(records),
            known_limitations=["Daily snapshot from data.gov.in; historical depth requires scheduled accumulation."],
            download_status="SUCCESS" if records else "PARTIAL",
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
            known_limitations=["API request failed; no synthetic fallback generated."],
            download_status="FAILED",
            error_detail=str(exc),
        )
        write_manifest(manifest, manifest_path)
        return manifest
