"""
Realistic Agricultural Transport & Market Simulator for BharatFarm.

All quantities are in canonical kilograms (kg), distances in kilometres (km),
durations in minutes (min), and monetary values in Indian Rupees (INR).
Simulation episodes are explicitly tagged as SIMULATION-TRAINED / SYNTHETIC.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Optional, Tuple
import numpy as np
import pandas as pd

_WEATHER_PARQUET = Path(__file__).resolve().parent.parent.parent / "data" / "processed" / "weather_wb_2024.parquet"
_WEATHER_DF: Optional[pd.DataFrame] = None


def _get_weather_df() -> Optional[pd.DataFrame]:
    global _WEATHER_DF
    if _WEATHER_DF is None and _WEATHER_PARQUET.exists():
        _WEATHER_DF = pd.read_parquet(_WEATHER_PARQUET)
    return _WEATHER_DF


@dataclass(frozen=True)
class CropProfile:
    name: str
    daily_spoilage_rate: float  # fraction of remaining quality/qty lost per day
    base_price_per_kg_inr: float
    price_volatility: float  # daily std dev fraction


CROP_PROFILES: Dict[str, CropProfile] = {
    "tomato": CropProfile("tomato", daily_spoilage_rate=0.08, base_price_per_kg_inr=24.0, price_volatility=0.12),
    "onion": CropProfile("onion", daily_spoilage_rate=0.02, base_price_per_kg_inr=28.0, price_volatility=0.08),
    "potato": CropProfile("potato", daily_spoilage_rate=0.015, base_price_per_kg_inr=20.0, price_volatility=0.06),
    "wheat": CropProfile("wheat", daily_spoilage_rate=0.002, base_price_per_kg_inr=25.0, price_volatility=0.03),
    "soybean": CropProfile("soybean", daily_spoilage_rate=0.003, base_price_per_kg_inr=46.0, price_volatility=0.04),
}


@dataclass
class MarketCandidate:
    market_id: str
    market_name: str
    modal_price_per_kg_inr: float
    min_price_per_kg_inr: float
    max_price_per_kg_inr: float
    price_freshness_hours: float
    road_distance_km: float
    road_duration_min: float
    pool_available: bool
    pool_remaining_kg: float
    pool_utilization: float
    transporter_available: bool
    estimated_transport_cost_inr: float
    is_road_accessible: bool = True
    has_valid_price: bool = True

    def is_feasible(self, required_qty_kg: float) -> bool:
        if not self.is_road_accessible or not self.has_valid_price:
            return False
        if self.pool_available and self.pool_remaining_kg >= required_qty_kg:
            return True
        return self.transporter_available


@dataclass
class SimulationScenario:
    seed: int
    crop: str
    quantity_kg: float
    inventory_age_days: float
    max_horizon_days: int
    weather_risk: float  # [0, 1]
    markets: List[MarketCandidate] = field(default_factory=list)


def generate_scenario(seed: int, n_markets: int = 3) -> SimulationScenario:
    rng = np.random.default_rng(seed)
    crop_name = str(rng.choice(list(CROP_PROFILES.keys())))
    profile = CROP_PROFILES[crop_name]
    quantity_kg = float(np.round(rng.uniform(300.0, 2500.0), 1))
    inventory_age_days = float(np.round(rng.uniform(0.0, 2.0), 2))

    w_df = _get_weather_df()
    if w_df is not None and len(w_df) > 0:
        row = w_df.iloc[int(rng.integers(0, len(w_df)))]
        precip = float(row["precip_sum_mm"])
        hum = float(row["humidity_mean_pct"])
        weather_risk = float(np.round(np.clip(0.3 * (hum / 100.0) + 0.7 * min(1.0, precip / 50.0), 0.0, 1.0), 3))
    else:
        weather_risk = float(np.round(rng.uniform(0.0, 0.7), 3))

    markets: List[MarketCandidate] = []
    for idx in range(n_markets):
        dist_km = float(np.round(rng.uniform(12.0, 95.0), 1))
        dur_min = float(np.round(dist_km * rng.uniform(1.4, 2.1), 1))
        price_mult = float(rng.normal(1.0 + 0.0015 * dist_km, profile.price_volatility))
        modal_price = float(np.round(max(5.0, profile.base_price_per_kg_inr * price_mult), 2))
        spread = modal_price * 0.12
        pool_avail = bool(rng.random() < 0.65)
        pool_cap = 5000.0
        pool_used = float(np.round(rng.uniform(1000.0, 4600.0), 1)) if pool_avail else 0.0
        pool_rem = max(0.0, pool_cap - pool_used) if pool_avail else 0.0
        transporter_avail = bool(rng.random() < 0.85)

        # Deterministic transport cost baseline: fixed + per-km, shared if pool available
        base_cost = 600.0 + dist_km * 18.0
        est_cost = base_cost * (quantity_kg / max(pool_cap, quantity_kg)) if (pool_avail and pool_rem >= quantity_kg) else base_cost

        markets.append(
            MarketCandidate(
                market_id=f"MKT-{idx+1:03d}",
                market_name=f"Mandi {chr(65 + idx)}",
                modal_price_per_kg_inr=modal_price,
                min_price_per_kg_inr=round(modal_price - spread, 2),
                max_price_per_kg_inr=round(modal_price + spread, 2),
                price_freshness_hours=float(np.round(rng.uniform(1.0, 36.0), 1)),
                road_distance_km=dist_km,
                road_duration_min=dur_min,
                pool_available=pool_avail,
                pool_remaining_kg=pool_rem,
                pool_utilization=round(pool_used / pool_cap, 3) if pool_avail else 0.0,
                transporter_available=transporter_avail,
                estimated_transport_cost_inr=round(est_cost, 2),
                is_road_accessible=True,
                has_valid_price=True,
            )
        )

    return SimulationScenario(
        seed=seed,
        crop=crop_name,
        quantity_kg=quantity_kg,
        inventory_age_days=inventory_age_days,
        max_horizon_days=5,
        weather_risk=weather_risk,
        markets=markets,
    )
