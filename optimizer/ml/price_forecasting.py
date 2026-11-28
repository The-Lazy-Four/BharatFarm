from typing import List, Optional
import numpy as np
from pydantic import BaseModel


class PriceForecastRequest(BaseModel):
    commodity: str
    market: str
    historical_modal_prices: List[float]
    horizon_days: int = 1


class PriceForecastResponse(BaseModel):
    status: str
    commodity: str
    market: str
    baseline_naive_inr: Optional[float] = None
    moving_avg_3d_inr: Optional[float] = None
    model_version: str = "price-baseline-v1.0.0"
    reason: Optional[str] = None


def forecast_price_baseline(req: PriceForecastRequest) -> PriceForecastResponse:
    prices = [p for p in req.historical_modal_prices if np.isfinite(p) and p > 0]
    if len(prices) < 3:
        return PriceForecastResponse(
            status="BLOCKED_BY_DATA",
            commodity=req.commodity,
            market=req.market,
            reason="At least 3 valid historical modal prices are required for baseline forecasting.",
        )

    naive = round(float(prices[-1]), 2)
    ma3 = round(float(np.mean(prices[-3:])), 2)
    return PriceForecastResponse(
        status="BASELINE_ONLY",
        commodity=req.commodity,
        market=req.market,
        baseline_naive_inr=naive,
        moving_avg_3d_inr=ma3,
        reason="ML model training is BLOCKED_BY_DATA (< 30 chronological observations); serving transparent naive & 3-day moving average baselines.",
    )
