"""Crop-specific weather exposure analysis using documented agronomic thresholds."""

from __future__ import annotations

from typing import Optional
from crop_market_risk.config import AGRONOMIC_THRESHOLDS


def assess_weather_exposure(
    crop: str,
    historical_avg_temp_c: Optional[float] = None,
    historical_rainfall_mm: Optional[float] = None,
) -> str:
    key = crop.strip().lower()
    if key not in AGRONOMIC_THRESHOLDS:
        return "UNAVAILABLE: No documented agronomic thresholds for this crop."
    if historical_avg_temp_c is None and historical_rainfall_mm is None:
        return "UNAVAILABLE: Historical weather observations not provided."
    thresholds = AGRONOMIC_THRESHOLDS[key]
    flags = []
    if historical_avg_temp_c is not None:
        lo, hi = thresholds["temp_c"]
        if not (lo <= historical_avg_temp_c <= hi):
            flags.append(f"Historical temp ({historical_avg_temp_c}C) outside optimal [{lo}, {hi}]C")
    if historical_rainfall_mm is not None:
        lo, hi = thresholds["rainfall_mm"]
        if not (lo <= historical_rainfall_mm <= hi):
            flags.append(f"Historical rainfall ({historical_rainfall_mm}mm) outside optimal [{lo}, {hi}]mm")
    if not flags:
        return "HISTORICAL_WITHIN_THRESHOLDS (not a future weather forecast)"
    return "HISTORICAL_EXPOSURE_FLAGGED: " + "; ".join(flags)
