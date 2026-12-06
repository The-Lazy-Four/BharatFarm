"""Empirical financial risk engine backed by local historical datasets when available."""
from __future__ import annotations

import numpy as np

from crop_market_risk.config import MIN_INDEPENDENT_HARVEST_YEARS_FOR_EMPIRICAL_RISK
from crop_market_risk.local_data import load_local_apy, load_local_price_evidence
from crop_market_risk.profitability import compute_profitability
from crop_market_risk.schemas import CropRiskAnalyzeRequest, RiskAnalysisResponse
from crop_market_risk.supply_analysis import assess_local_supply_pressure
from crop_market_risk.weather_analysis import assess_weather_exposure


def analyze_crop_risk(req: CropRiskAnalyzeRequest) -> RiskAnalysisResponse:
    local_prices = load_local_price_evidence(req.crop, req.district)
    apy = load_local_apy(req.crop, req.district, req.season)

    # Prefer locally ingested, provenance-tracked historical prices.
    # Each value is a district/crop calendar-year median, not a daily row.
    if local_prices.get("available"):
        annual_prices = [float(p) for p in local_prices.get("prices", []) if np.isfinite(p) and p > 0]
        annual_years = [int(y) for y in local_prices.get("years", [])]
        price_source = local_prices.get("source", "local_mandi_parquet")
        daily_rows = int(local_prices.get("daily_rows", 0))
        geo_resolution = local_prices.get("geographic_resolution", "district")
        latest_date = local_prices.get("latest_date")
    else:
        # Caller-supplied prices without year labels can inform indicative profitability,
        # but cannot be treated as independent observations for a probability estimate.
        supplied = [float(p) for p in req.historical_modal_prices if np.isfinite(p) and p > 0]
        annual_prices = []
        annual_years = []
        if req.historical_price_years and len(req.historical_price_years) == len(supplied):
            year_groups: dict[int, list[float]] = {}
            for year, price in zip(req.historical_price_years, supplied):
                year_groups.setdefault(int(year), []).append(price)
            annual_years = sorted(year_groups)
            annual_prices = [float(np.median(year_groups[y])) for y in annual_years]
        price_source = "caller_supplied"
        daily_rows = len(supplied)
        geo_resolution = "caller_supplied"
        latest_date = None

    # APY is used only as a historical district baseline. Caller-supplied area wins
    # when explicitly provided, but it remains separately identified in provenance.
    district_area_acres = req.historical_district_area_acres
    if district_area_acres is None and apy.get("available"):
        district_area_acres = float(apy["area_acres"])

    supply_note = assess_local_supply_pressure(
        req.confirmed_nearby_area_acres,
        district_area_acres,
        req.radius_km,
        registered_farmer_count=req.nearby_registered_farmer_count,
        active_listing_count=req.nearby_active_listing_count,
        confirmed_supply_kg=req.nearby_confirmed_supply_kg,
        weighted_farmgate_price_inr_per_kg=req.nearby_weighted_farmgate_price_inr_per_kg,
        geographic_resolution=geo_resolution,
    )
    weather_status = assess_weather_exposure(req.crop)

    usable_prices = [p for p in annual_prices if np.isfinite(p) and p > 0]
    independent_years = len(set(annual_years)) if annual_years else 0
    enough_years = independent_years >= MIN_INDEPENDENT_HARVEST_YEARS_FOR_EMPIRICAL_RISK

    # A caller can still receive an indicative break-even comparison when there are
    # fewer than eight years, but the API must not fabricate a probability.
    indicative = usable_prices or [
        float(p) for p in req.historical_modal_prices if np.isfinite(p) and p > 0
    ]
    median_p = float(np.median(indicative)) if indicative else None
    p10 = float(np.percentile(indicative, 10)) if indicative else None
    cv = None
    if len(indicative) >= 2 and float(np.mean(indicative)) > 0:
        cv = float(np.std(indicative, ddof=1) / np.mean(indicative))

    prof = compute_profitability(req.expected_yield_quintals, req.cost_breakdown, median_p)
    probability_below_be = None
    if enough_years and prof.break_even_price_inr_per_quintal > 0:
        probability_below_be = float(np.mean(
            np.asarray(usable_prices) < prof.break_even_price_inr_per_quintal
        ))

    limitations = [
        "The engine is a transparent empirical baseline, not a trained or externally validated ML model.",
        "Expected yield and cultivation costs are farmer-entered estimates, not guaranteed outcomes.",
        "Annual calendar-year price medians are not crop-specific harvest-window outcomes; a verified crop calendar is needed for harvest-timing risk.",
        "Historical price distributions do not guarantee future prices.",
    ]
    if not enough_years:
        limitations.append(
            f"At least {MIN_INDEPENDENT_HARVEST_YEARS_FOR_EMPIRICAL_RISK} distinct annual price observations are required "
            f"for a probability estimate; only {independent_years} independent years are available."
        )
    if not apy.get("available"):
        limitations.append("DES/UPAg district crop area was not found for this crop, district and season.")
    if not local_prices.get("available"):
        limitations.append("Local historical mandi dataset is unavailable or has no matching district/crop rows.")

    provenance = {
        "prices": price_source,
        "price_geographic_resolution": geo_resolution,
        "price_aggregation": "median_modal_price_by_calendar_year",
        "price_daily_rows_used": str(daily_rows),
        "independent_annual_observations": str(independent_years),
        "crop_area": apy.get("source", "caller_supplied_or_unavailable") if apy.get("available") else (
            "caller_supplied" if req.historical_district_area_acres is not None else "unavailable"
        ),
        "farmer_supply": "authenticated_supabase_aggregates" if (
            req.nearby_registered_farmer_count or req.nearby_active_listing_count
        ) else "no_local_farmer_aggregates",
        "weather": "local_open_meteo_era5_dataset_if_configured",
    }
    freshness = latest_date or "historical_local_dataset"

    return RiskAnalysisResponse(
        crop=req.crop,
        season=req.season,
        district=req.district,
        area_acres=req.area_acres,
        expected_yield_quintals=req.expected_yield_quintals,
        model_status="BASELINE_ONLY",
        risk_status="COMPUTED" if enough_years else "INSUFFICIENT_EVIDENCE",
        profitability=prof,
        probability_below_breakeven=round(probability_below_be, 4) if probability_below_be is not None else None,
        downside_p10_price=round(p10, 2) if p10 is not None else None,
        median_price=round(median_p, 2) if median_p is not None else None,
        price_volatility_cv=round(cv, 4) if cv is not None else None,
        supply_pressure_note=supply_note,
        weather_exposure_status=weather_status,
        data_provenance=provenance,
        data_freshness=freshness,
        confidence="MODERATE" if enough_years and independent_years >= 12 else (
            "LOW" if indicative else "UNAVAILABLE"
        ),
        limitations=limitations,
    )
