"""Empirical financial risk engine (no arbitrary weighted scores or fabricated probabilities)."""

from __future__ import annotations

import numpy as np

from crop_market_risk.config import MIN_PRICE_OBSERVATIONS_FOR_EMPIRICAL_RISK
from crop_market_risk.profitability import compute_profitability
from crop_market_risk.schemas import CropRiskAnalyzeRequest, RiskAnalysisResponse
from crop_market_risk.supply_analysis import assess_local_supply_pressure
from crop_market_risk.weather_analysis import assess_weather_exposure


def analyze_crop_risk(req: CropRiskAnalyzeRequest) -> RiskAnalysisResponse:
    prices = [p for p in req.historical_modal_prices if np.isfinite(p) and p > 0]
    supply_note = assess_local_supply_pressure(
        req.confirmed_nearby_area_acres,
        req.historical_district_area_acres,
        req.radius_km,
    )
    weather_status = assess_weather_exposure(req.crop)

    if len(prices) < MIN_PRICE_OBSERVATIONS_FOR_EMPIRICAL_RISK:
        prof = compute_profitability(req.expected_yield_quintals, req.cost_breakdown, None)
        return RiskAnalysisResponse(
            crop=req.crop,
            season=req.season,
            district=req.district,
            model_status="BASELINE_ONLY",
            risk_status="INSUFFICIENT_EVIDENCE",
            profitability=prof,
            supply_pressure_note=supply_note,
            weather_exposure_status=weather_status,
            data_provenance={
                "prices": f"user_or_caller_supplied ({len(prices)} obs)",
                "cultivation": "farmer_reported_and_district_stats",
            },
            data_freshness="caller_provided",
            confidence="UNAVAILABLE",
            limitations=[
                f"At least {MIN_PRICE_OBSERVATIONS_FOR_EMPIRICAL_RISK} historical modal prices are required to estimate empirical break-even risk; received {len(prices)}.",
                "Expected yield and cultivation costs are farmer-supplied estimates, not guaranteed outcomes.",
            ],
        )

    arr = np.array(prices, dtype=float)
    median_p = float(np.median(arr))
    p10 = float(np.percentile(arr, 10))
    mean_p = float(np.mean(arr))
    cv = float(np.std(arr, ddof=1) / mean_p) if mean_p > 0 else 0.0

    prof = compute_profitability(req.expected_yield_quintals, req.cost_breakdown, median_p)
    prob_below_be = float(np.mean(arr < prof.break_even_price_inr_per_quintal))

    return RiskAnalysisResponse(
        crop=req.crop,
        season=req.season,
        district=req.district,
        model_status="BASELINE_ONLY",
        risk_status="COMPUTED",
        profitability=prof,
        probability_below_breakeven=round(prob_below_be, 4),
        downside_p10_price=round(p10, 2),
        median_price=round(median_p, 2),
        price_volatility_cv=round(cv, 4),
        supply_pressure_note=supply_note,
        weather_exposure_status=weather_status,
        data_provenance={
            "prices": f"empirical_historical ({len(prices)} obs)",
            "cultivation": "farmer_reported_and_district_stats",
        },
        data_freshness="caller_provided",
        confidence="MODERATE" if len(prices) >= 24 else "LOW",
        limitations=[
            "Empirical distribution reflects historical price realizations, not a guaranteed future distribution.",
            "Expected yield and cultivation costs are farmer-supplied estimates.",
        ],
    )
