"""Crop cultivation & production statistics ingestion (DESAGRI / WBDCS / data.gov.in)."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Optional

import pandas as pd

from data_pipeline.manifest import DatasetManifest, compute_file_sha256, write_manifest


CANONICAL_APY_COLUMNS = [
    "state",
    "district",
    "crop",
    "season",
    "agricultural_year",
    "area_hectares",
    "production_tonnes",
    "yield_kg_per_hectare",
    "source",
]


def import_apy_file(file_path: Path, output_dir: Path, source_label: str = "desagri_apy_export") -> DatasetManifest:
    """Import an officially downloaded DES APY CSV/XLSX file into canonical district-level schema."""
    manifest_path = output_dir / "manifests" / "crop_desagri_manifest.json"
    if not file_path.exists() or file_path.stat().st_size == 0:
        manifest = DatasetManifest(
            dataset_id="crop_desagri_apy",
            source_url="https://data.desagri.gov.in/website/apy-query-report-web",
            publisher="Directorate of Economics and Statistics, Ministry of Agriculture",
            coverage_period="N/A",
            geographic_coverage="India",
            schema_name="district_season_crop_apy",
            license="Government Open Data License - India",
            known_limitations=["APY file missing or empty; no synthetic crop statistics generated."],
            download_status="BLOCKED_BY_DATA",
            error_detail=f"Missing or empty file: {file_path}",
        )
        write_manifest(manifest, manifest_path)
        return manifest

    df = pd.read_excel(file_path) if file_path.suffix.lower() in {".xlsx", ".xls"} else pd.read_csv(file_path)
    df.columns = [str(c).strip().lower().replace(" ", "_") for c in df.columns]
    col_map = {
        "state_name": "state",
        "district_name": "district",
        "crop_year": "agricultural_year",
        "year": "agricultural_year",
        "area": "area_hectares",
        "production": "production_tonnes",
        "yield": "yield_kg_per_hectare",
    }
    df = df.rename(columns={k: v for k, v in col_map.items() if k in df.columns and v not in df.columns})
    df["source"] = source_label

    for col in ["area_hectares", "production_tonnes", "yield_kg_per_hectare"]:
        if col in df.columns:
            df[col] = pd.to_numeric(df[col], errors="coerce")

    out_path = output_dir / "processed" / "crop_statistics" / "apy_normalized.csv"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(out_path, index=False)

    manifest = DatasetManifest(
        dataset_id="crop_desagri_apy",
        source_url="https://data.desagri.gov.in/website/apy-query-report-web",
        publisher="Directorate of Economics and Statistics, Ministry of Agriculture",
        coverage_period=f"{df['agricultural_year'].min()} to {df['agricultural_year'].max()}" if "agricultural_year" in df.columns and len(df) else "N/A",
        geographic_coverage="District-level (DES APY)",
        schema_name="district_season_crop_apy",
        license="Government Open Data License - India",
        file_checksum=compute_file_sha256(out_path),
        record_count=len(df),
        known_limitations=["District-level APY statistics; not individual farm observations."],
        download_status="SUCCESS" if len(df) > 0 else "PARTIAL",
    )
    write_manifest(manifest, manifest_path)
    return manifest


def ingest_crop_statistics(
    output_dir: Path,
    source: str = "wbdcs",
    credentials_configured: Optional[bool] = None,
) -> DatasetManifest:
    """Record crop dataset ingestion or explicit BLOCKED_BY_ACCESS when portal credentials are absent."""
    manifest_path = output_dir / "manifests" / f"crop_{source}_manifest.json"
    has_creds = credentials_configured if credentials_configured is not None else bool(
        os.environ.get("WBDCS_API_TOKEN") or os.environ.get("DATA_GOV_IN_API_KEY") or os.environ.get("DATA_GOV_API_KEY")
    )

    if source == "wbdcs" and not has_creds:
        manifest = DatasetManifest(
            dataset_id="crop_wbdcs_agristack",
            source_url="https://wbdcs.agristack.gov.in/crop-survey-wb/",
            publisher="Department of Agriculture, Govt. of West Bengal (AgriStack)",
            coverage_period="N/A",
            geographic_coverage="West Bengal",
            schema_name="crop_cultivation_record",
            license="Restricted Government Portal",
            known_limitations=[
                "Portal requires authorized AgriStack/WBDCS credentials.",
                "No synthetic farmer or crop records generated.",
            ],
            download_status="BLOCKED_BY_ACCESS",
            error_detail="Missing WBDCS_API_TOKEN",
        )
        write_manifest(manifest, manifest_path)
        return manifest

    manifest = DatasetManifest(
        dataset_id=f"crop_{source}",
        source_url="https://data.desagri.gov.in/website/apy-query-report-web",
        publisher="Directorate of Economics and Statistics, Ministry of Agriculture",
        coverage_period="N/A",
        geographic_coverage="India",
        schema_name="district_season_crop_apy",
        license="Government Open Data License - India",
        known_limitations=["District-level APY statistics; not individual farm observations."],
        download_status="BLOCKED_BY_ACCESS" if not has_creds else "PARTIAL",
        error_detail="Automated download requires portal session or API key; use import_apy_file() for official exports." if not has_creds else None,
    )
    write_manifest(manifest, manifest_path)
    return manifest
