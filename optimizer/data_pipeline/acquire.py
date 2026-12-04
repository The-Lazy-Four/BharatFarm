"""
Reproducible Data Acquisition Pipeline for BharatFarm.
All datasets and manifests are stored on D: under BharatFarm/data/.
"""
from __future__ import annotations

import hashlib
import json
import os
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
DATA_DIR = REPO_ROOT / "data"
RAW_DIR = DATA_DIR / "raw"
MANIFESTS_DIR = DATA_DIR / "manifests"

WB_MANDI_LOCATIONS = [
    {"name": "Kolkata", "district": "Kolkata", "lat": 22.5726, "lng": 88.3639},
    {"name": "Siliguri", "district": "Darjeeling", "lat": 26.7271, "lng": 88.3953},
    {"name": "Malda", "district": "Malda", "lat": 25.0108, "lng": 88.1411},
    {"name": "Bardhaman", "district": "Purba Bardhaman", "lat": 23.2324, "lng": 87.8615},
]


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def write_manifest(name: str, manifest: Dict[str, Any]) -> Path:
    MANIFESTS_DIR.mkdir(parents=True, exist_ok=True)
    out = MANIFESTS_DIR / f"{name}.json"
    with open(out, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
    return out


def fetch_with_retry(url: str, params: Optional[Dict[str, Any]] = None, retries: int = 3, timeout: float = 20.0) -> httpx.Response:
    last_err: Optional[Exception] = None
    for attempt in range(retries):
        try:
            with httpx.Client(timeout=timeout, follow_redirects=True) as client:
                resp = client.get(url, params=params)
                resp.raise_for_status()
                return resp
        except Exception as exc:
            last_err = exc
            time.sleep(1.0 * (attempt + 1))
    raise RuntimeError(f"Failed after {retries} retries for {url}: {last_err}")


def acquire_open_meteo_weather(start_date: str = "2024-01-01", end_date: str = "2024-12-31") -> Path:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    out_file = RAW_DIR / f"open_meteo_wb_{start_date}_{end_date}.json"
    all_records: List[Dict[str, Any]] = []

    for loc in WB_MANDI_LOCATIONS:
        resp = fetch_with_retry(
            "https://archive-api.open-meteo.com/v1/archive",
            params={
                "latitude": loc["lat"],
                "longitude": loc["lng"],
                "start_date": start_date,
                "end_date": end_date,
                "daily": "temperature_2m_mean,relative_humidity_2m_mean,precipitation_sum,wind_speed_10m_max,weather_code",
                "timezone": "Asia/Kolkata",
            },
        )
        payload = resp.json()
        all_records.append(
            {
                "location": loc,
                "grid_latitude": payload.get("latitude"),
                "grid_longitude": payload.get("longitude"),
                "daily_units": payload.get("daily_units"),
                "daily": payload.get("daily"),
            }
        )
        time.sleep(0.25)

    with open(out_file, "w", encoding="utf-8") as f:
        json.dump(all_records, f, indent=2)

    write_manifest(
        "open_meteo_weather",
        {
            "dataset_name": "Open-Meteo Historical Weather Reanalysis (West Bengal)",
            "original_url": "https://archive-api.open-meteo.com/v1/archive",
            "publisher": "Open-Meteo (ERA5 / IFS Reanalysis)",
            "retrieval_date": datetime.now(timezone.utc).isoformat(),
            "dataset_period": f"{start_date} to {end_date}",
            "file_format": "JSON",
            "file_path": str(out_file),
            "file_size_bytes": out_file.stat().st_size,
            "sha256": sha256_file(out_file),
            "license": "CC-BY 4.0",
            "attribution": "Weather data by Open-Meteo.com",
            "geographic_coverage": "West Bengal (Kolkata, Siliguri, Malda, Bardhaman)",
            "known_limitations": "Model-based reanalysis, not direct weather-station observations.",
            "status": "DOWNLOADED",
        },
    )
    return out_file


def check_agmarknet_and_osm_manifests() -> None:
    api_key = os.environ.get("DATA_GOV_IN_API_KEY", "").strip()
    ag_status = "CONFIGURED" if api_key and api_key != "your-data-gov-in-api-key" else "API_KEY_NOT_CONFIGURED"
    write_manifest(
        "agmarknet_mandi",
        {
            "dataset_name": "AGMARKNET Current Daily Price (data.gov.in)",
            "original_url": "https://data.gov.in/apis/9ef84268-d588-465a-a308-a864a43d0070",
            "publisher": "Directorate of Marketing & Inspection (DMI), Ministry of Agriculture, India",
            "retrieval_date": datetime.now(timezone.utc).isoformat(),
            "license": "Government Open Data License - India (GODL)",
            "status": ag_status,
            "known_limitations": "Daily API provides current snapshot; historical backfill requires scheduled daily collection.",
        },
    )

    write_manifest(
        "osm_eastern_india",
        {
            "dataset_name": "OpenStreetMap Eastern India Extract (Geofabrik)",
            "original_url": "https://download.geofabrik.de/asia/india/eastern-zone-latest.osm.pbf",
            "publisher": "OpenStreetMap contributors / Geofabrik GmbH",
            "retrieval_date": datetime.now(timezone.utc).isoformat(),
            "license": "Open Database License (ODbL) 1.0",
            "attribution": "© OpenStreetMap contributors",
            "geographic_coverage": "Eastern India (including West Bengal)",
            "status": "REFERENCED_VIA_OSRM_LIVE_ROUTING",
        },
    )


if __name__ == "__main__":
    p = acquire_open_meteo_weather()
    check_agmarknet_and_osm_manifests()
    print(f"Acquired weather dataset: {p}")
