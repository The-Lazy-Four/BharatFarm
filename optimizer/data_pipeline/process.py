"""
Data Engineering, Normalization, Leakage-Safe Splits & Quality Reporting.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List

import numpy as np
import pandas as pd

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
DATA_DIR = REPO_ROOT / "data"


def process_weather_dataset(raw_json_path: Path) -> Dict[str, Any]:
    with open(raw_json_path, "r", encoding="utf-8") as f:
        raw = json.load(f)

    rows: List[Dict[str, Any]] = []
    for entry in raw:
        loc = entry["location"]
        daily = entry["daily"]
        dates = daily["time"]
        for i, d in enumerate(dates):
            rows.append(
                {
                    "date": d,
                    "location_name": loc["name"],
                    "district": loc["district"],
                    "lat": loc["lat"],
                    "lng": loc["lng"],
                    "temp_mean_c": daily["temperature_2m_mean"][i],
                    "humidity_mean_pct": daily["relative_humidity_2m_mean"][i],
                    "precip_sum_mm": daily["precipitation_sum"][i],
                    "wind_max_kmh": daily["wind_speed_10m_max"][i],
                    "weather_code": daily["weather_code"][i],
                }
            )

    df = pd.DataFrame(rows)
    df["date"] = pd.to_datetime(df["date"])
    before_dedup = len(df)
    df = df.drop_duplicates(subset=["district", "date"]).sort_values(["date", "district"]).reset_index(drop=True)

    processed_path = DATA_DIR / "processed" / "weather_wb_2024.parquet"
    processed_path.parent.mkdir(parents=True, exist_ok=True)
    df.to_parquet(processed_path, index=False)

    # Date-aware splits (no temporal leakage)
    train_df = df[df["date"] < "2024-09-01"].copy()
    val_df = df[(df["date"] >= "2024-09-01") & (df["date"] < "2024-11-01")].copy()
    test_df = df[df["date"] >= "2024-11-01"].copy()

    train_df.to_parquet(DATA_DIR / "training" / "weather_train.parquet", index=False)
    val_df.to_parquet(DATA_DIR / "validation" / "weather_val.parquet", index=False)
    test_df.to_parquet(DATA_DIR / "test" / "weather_test.parquet", index=False)

    # Fit scaler ONLY on training data
    num_cols = ["temp_mean_c", "humidity_mean_pct", "precip_sum_mm", "wind_max_kmh"]
    scaler = {
        col: {
            "mean": round(float(train_df[col].mean()), 4),
            "std": round(float(train_df[col].std(ddof=0) or 1.0), 4),
        }
        for col in num_cols
    }
    scaler_path = DATA_DIR / "features" / "weather_scaler.json"
    scaler_path.parent.mkdir(parents=True, exist_ok=True)
    with open(scaler_path, "w", encoding="utf-8") as f:
        json.dump(scaler, f, indent=2)

    report = {
        "total_rows": int(len(df)),
        "duplicates_removed": int(before_dedup - len(df)),
        "train_rows": int(len(train_df)),
        "val_rows": int(len(val_df)),
        "test_rows": int(len(test_df)),
        "missing_values": {col: int(df[col].isna().sum()) for col in num_cols},
        "districts": sorted(df["district"].unique().tolist()),
        "processed_path": str(processed_path),
    }
    report_path = DATA_DIR / "reports" / "data_quality_report.json"
    report_path.parent.mkdir(parents=True, exist_ok=True)
    with open(report_path, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)

    return report


if __name__ == "__main__":
    raw_file = DATA_DIR / "raw" / "open_meteo_wb_2024-01-01_2024-12-31.json"
    rep = process_weather_dataset(raw_file)
    print(json.dumps(rep, indent=2))
