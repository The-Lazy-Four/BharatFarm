"""Crop cultivation & production statistics ingestion (DESAGRI / WBDCS / data.gov.in)."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Optional

from data_pipeline.manifest import DatasetManifest, write_manifest


def ingest_crop_statistics(
    output_dir: Path,
    source: str = "wbdcs",
    credentials_configured: Optional[bool] = None,
) -> DatasetManifest:
    """Record crop dataset ingestion or explicit BLOCKED_BY_ACCESS when portal credentials are absent."""
    manifest_path = output_dir / "manifests" / f"crop_{source}_manifest.json"
    has_creds = credentials_configured if credentials_configured is not None else bool(
        os.environ.get("WBDCS_API_TOKEN") or os.environ.get("DATA_GOV_API_KEY")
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
        source_url="https://www.data.desagri.gov.in/website/apy-query-report-web",
        publisher="Directorate of Economics and Statistics, Ministry of Agriculture",
        coverage_period="N/A",
        geographic_coverage="India",
        schema_name="district_season_crop_apy",
        license="Government Open Data License - India",
        known_limitations=["District-level APY statistics; not individual farm observations."],
        download_status="BLOCKED_BY_ACCESS" if not has_creds else "PARTIAL",
        error_detail="Automated download requires portal session or API key." if not has_creds else None,
    )
    write_manifest(manifest, manifest_path)
    return manifest
