"""Configuration and documented agronomic thresholds for crop market risk."""

from __future__ import annotations

from typing import Dict, Tuple

ANALYTICAL_RADII_KM = (5.0, 10.0, 25.0)
MIN_INDEPENDENT_HARVEST_YEARS_FOR_EMPIRICAL_RISK = 8

# Documented optimal temperature (C) and seasonal rainfall (mm) ranges where available.
# Crops not listed here return an explicit UNAVAILABLE weather exposure indicator.
AGRONOMIC_THRESHOLDS: Dict[str, Dict[str, Tuple[float, float]]] = {
    "paddy": {"temp_c": (20.0, 35.0), "rainfall_mm": (1000.0, 2000.0)},
    "rice": {"temp_c": (20.0, 35.0), "rainfall_mm": (1000.0, 2000.0)},
    "wheat": {"temp_c": (10.0, 25.0), "rainfall_mm": (300.0, 750.0)},
    "potato": {"temp_c": (15.0, 25.0), "rainfall_mm": (400.0, 700.0)},
    "mustard": {"temp_c": (10.0, 25.0), "rainfall_mm": (250.0, 500.0)},
    "maize": {"temp_c": (18.0, 32.0), "rainfall_mm": (500.0, 1000.0)},
}
