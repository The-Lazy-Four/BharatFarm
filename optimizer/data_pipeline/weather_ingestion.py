"""Historical weather ingestion from Open-Meteo Archive API (reanalysis, not direct field-station obs)."""

from __future__ import annotations

import json
import logging
from datetime import date
from pathlib import Path
from typing import Optional

import httpx

from data_pipeline.manifest import DatasetManifest, compute_file_sha256, write_manifest

logger = logging.getLogger("bharatfarm.weather_ingestion")

OPEN_METEO_ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"


def ingest_historical_weather_open_meteo(
    output_dir: Path,
    latitude: float,
    longitude: float,
    start_date: date,
    end_date: date,
    timeout_sec: float = 15.0,
) -> DatasetManifest:
    manifest_path = output_dir / "manifests" / "weather_open_meteo_manifest.json"
    params = {
        "latitude": latitude,
        "longitude": longitude,
        "start_date": start_date.isoformat(),
        "end_date": end_date.isoformat(),
        "daily": "temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum,relative_humidity_2m_mean,wind_speed_10m_max,shortwave_radiation_sum",
        "timezone": "Asia/Kolkata",
    }
    try:
        with httpx.Client(timeout=timeout_sec) as client:
            resp = client.get(OPEN_METEO_ARCHIVE_URL, params=params)
            resp.raise_for_status()
            data = resp.json()

        raw_path = output_dir / "raw" / f"weather_{latitude:.3f}_{longitude:.3f}_{start_date}_{end_date}.json"
        raw_path.parent.mkdir(parents=True, exist_ok=True)
        with open(raw_path, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2)

        daily = data.get("daily", {})
        times = daily.get("time", [])
        manifest = DatasetManifest(
            dataset_id="weather_open_meteo_reanalysis",
            source_url=OPEN_METEO_ARCHIVE_URL,
            publisher="Open-Meteo (ERA5 / IFS Reanalysis)",
            coverage_period=f"{start_date.isoformat()} to {end_date.isoformat()}",
            geographic_coverage=f"lat={latitude}, lon={longitude}",
            schema_name="open_meteo_daily_reanalysis",
            license="CC BY 4.0",
            file_checksum=compute_file_sha256(raw_path),
            record_count=len(times),
            known_limitations=[
                "Gridded reanalysis data (ERA5/IFS), not direct field-station measurements.",
                "Spatial resolution is ~9-25 km depending on underlying reanalysis model.",
            ],
            download_status="SUCCESS" if times else "PARTIAL",
        )
        write_manifest(manifest, manifest_path)
        return manifest
    except Exception as exc:
        logger.error("Weather ingestion failed: %s", exc)
        manifest = DatasetManifest(
            dataset_id="weather_open_meteo_reanalysis",
            source_url=OPEN_METEO_ARCHIVE_URL,
            publisher="Open-Meteo (ERA5 / IFS Reanalysis)",
            coverage_period=f"{start_date.isoformat()} to {end_date.isoformat()}",
            geographic_coverage=f"lat={latitude}, lon={longitude}",
            schema_name="open_meteo_daily_reanalysis",
            license="CC BY 4.0",
            known_limitations=["API request failed; no synthetic weather data generated."],
            download_status="FAILED",
            error_detail=str(exc),
        )
        write_manifest(manifest, manifest_path)
        return manifest
