"""Historical weather ingestion from Open-Meteo Archive API (ERA5 reanalysis, not direct field-station obs)."""

from __future__ import annotations

import json
import logging
import time
from datetime import date
from pathlib import Path
from typing import Optional

import httpx
import pandas as pd

from data_pipeline.manifest import DatasetManifest, compute_file_sha256, write_manifest

logger = logging.getLogger("bharatfarm.weather_ingestion")

OPEN_METEO_ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"


def ingest_historical_weather_open_meteo(
    output_dir: Path,
    latitude: float,
    longitude: float,
    start_date: date,
    end_date: date,
    model: str = "era5",
    timeout_sec: float = 20.0,
    max_retries: int = 3,
) -> DatasetManifest:
    manifest_path = output_dir / "manifests" / "weather_open_meteo_manifest.json"
    raw_path = output_dir / "raw" / "weather" / f"weather_{model}_{latitude:.3f}_{longitude:.3f}_{start_date}_{end_date}.json"
    proc_path = output_dir / "processed" / "weather" / f"weather_{model}_{latitude:.3f}_{longitude:.3f}_{start_date}_{end_date}.csv"

    params = {
        "latitude": latitude,
        "longitude": longitude,
        "start_date": start_date.isoformat(),
        "end_date": end_date.isoformat(),
        "daily": "temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum,relative_humidity_2m_mean,wind_speed_10m_max,shortwave_radiation_sum",
        "timezone": "Asia/Kolkata",
        "models": model,
    }
    try:
        data = None
        last_exc: Optional[Exception] = None
        with httpx.Client(timeout=timeout_sec) as client:
            for attempt in range(max_retries):
                try:
                    resp = client.get(OPEN_METEO_ARCHIVE_URL, params=params)
                    resp.raise_for_status()
                    data = resp.json()
                    break
                except Exception as exc:
                    last_exc = exc
                    if attempt < max_retries - 1:
                        time.sleep(min(0.5 * (2 ** attempt), 4))

        if data is None:
            raise last_exc or RuntimeError("Weather request failed")

        raw_path.parent.mkdir(parents=True, exist_ok=True)
        raw_path.write_text(json.dumps(data, indent=2), encoding="utf-8")

        daily = data.get("daily", {})
        times = daily.get("time", [])
        if times:
            df = pd.DataFrame(daily)
            df["requested_latitude"] = latitude
            df["requested_longitude"] = longitude
            df["grid_latitude"] = data.get("latitude")
            df["grid_longitude"] = data.get("longitude")
            df["reanalysis_model"] = model
            df["timezone"] = data.get("timezone", "Asia/Kolkata")
            proc_path.parent.mkdir(parents=True, exist_ok=True)
            df.to_csv(proc_path, index=False)

        manifest = DatasetManifest(
            dataset_id=f"weather_open_meteo_{model}",
            source_url=OPEN_METEO_ARCHIVE_URL,
            publisher=f"Open-Meteo ({model.upper()} Reanalysis)",
            coverage_period=f"{start_date.isoformat()} to {end_date.isoformat()}",
            geographic_coverage=f"req=({latitude},{longitude}) grid=({data.get('latitude')},{data.get('longitude')})",
            schema_name="open_meteo_daily_reanalysis",
            license="CC BY 4.0",
            file_checksum=compute_file_sha256(raw_path),
            record_count=len(times),
            known_limitations=[
                f"Gridded reanalysis data ({model.upper()}), not direct field-station measurements.",
                "Spatial resolution is ~25 km (ERA5) / ~9 km (ERA5-Land).",
            ],
            download_status="SUCCESS" if times else "PARTIAL",
        )
        write_manifest(manifest, manifest_path)
        return manifest
    except Exception as exc:
        logger.error("Weather ingestion failed: %s", exc)
        manifest = DatasetManifest(
            dataset_id=f"weather_open_meteo_{model}",
            source_url=OPEN_METEO_ARCHIVE_URL,
            publisher=f"Open-Meteo ({model.upper()} Reanalysis)",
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
