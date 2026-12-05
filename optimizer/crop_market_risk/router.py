"""FastAPI router for the Crop Market Risk Engine."""

from __future__ import annotations

from fastapi import APIRouter

from crop_market_risk.model_registry import CROP_RISK_MODEL_REGISTRY
from crop_market_risk.local_data import get_local_dataset_status
from crop_market_risk.profitability import compute_profitability
from crop_market_risk.recommendation import CropComparisonResponse, compare_crops
from crop_market_risk.risk_engine import analyze_crop_risk
from crop_market_risk.schemas import (
    CropCompareRequest,
    CropRiskAnalyzeRequest,
    CultivationCostBreakdown,
    RiskAnalysisResponse,
    WhatIfRequest,
)

router = APIRouter(prefix="/crop-market-risk", tags=["crop-market-risk"])


@router.get("/health")
def crop_risk_health():
    return {"status": "ok", "module": "crop_market_risk", "version": "1.0.0"}


@router.get("/model-status")
def crop_risk_model_status():
    return {k: v.model_dump() for k, v in CROP_RISK_MODEL_REGISTRY.items()}


@router.get("/data-status")
def crop_risk_data_status():
    return get_local_dataset_status()


@router.post("/analyze", response_model=RiskAnalysisResponse)
def crop_risk_analyze(req: CropRiskAnalyzeRequest):
    return analyze_crop_risk(req)


@router.post("/compare", response_model=CropComparisonResponse)
@router.post("/compare-crops", response_model=CropComparisonResponse)
def crop_risk_compare(req: CropCompareRequest):
    return compare_crops(req)


@router.post("/what-if", response_model=RiskAnalysisResponse)
def crop_risk_what_if(req: WhatIfRequest):
    base = req.base_request
    scaled_cost = CultivationCostBreakdown(
        other_inr=round(base.cost_breakdown.total_inr * req.cost_multiplier, 2)
    )
    modified = CropRiskAnalyzeRequest(
        crop=base.crop,
        season=base.season,
        district=base.district,
        latitude=base.latitude,
        longitude=base.longitude,
        area_acres=base.area_acres,
        expected_yield_quintals=round(base.expected_yield_quintals * req.yield_multiplier, 4),
        cost_breakdown=scaled_cost,
        historical_modal_prices=base.historical_modal_prices,
        confirmed_nearby_area_acres=base.confirmed_nearby_area_acres,
        historical_district_area_acres=base.historical_district_area_acres,
        radius_km=base.radius_km,
    )
    res = analyze_crop_risk(modified)
    if req.price_override_inr_per_quintal is not None:
        res.profitability = compute_profitability(
            modified.expected_yield_quintals,
            scaled_cost,
            req.price_override_inr_per_quintal,
        )
    res.limitations.append("What-if scenario is a deterministic sensitivity check, not a statistical forecast.")
    return res
