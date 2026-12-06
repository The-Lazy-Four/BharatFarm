"""Pydantic schemas for the independent Three-Dataset Crop Market Risk Engine."""

from __future__ import annotations

from typing import Dict, List, Literal, Optional
from pydantic import BaseModel, Field

ModelStatusType = Literal[
    "NOT_TRAINED",
    "BLOCKED_BY_DATA",
    "BASELINE_ONLY",
    "EXPERIMENTAL",
    "VALIDATED",
    "RETIRED",
]


class CultivationCostBreakdown(BaseModel):
    seeds_inr: float = Field(default=0.0, ge=0)
    fertilizer_inr: float = Field(default=0.0, ge=0)
    pesticides_inr: float = Field(default=0.0, ge=0)
    labour_inr: float = Field(default=0.0, ge=0)
    irrigation_inr: float = Field(default=0.0, ge=0)
    machinery_inr: float = Field(default=0.0, ge=0)
    harvesting_inr: float = Field(default=0.0, ge=0)
    transportation_inr: float = Field(default=0.0, ge=0)
    other_inr: float = Field(default=0.0, ge=0)

    @property
    def total_inr(self) -> float:
        return (
            self.seeds_inr
            + self.fertilizer_inr
            + self.pesticides_inr
            + self.labour_inr
            + self.irrigation_inr
            + self.machinery_inr
            + self.harvesting_inr
            + self.transportation_inr
            + self.other_inr
        )


class CropRiskAnalyzeRequest(BaseModel):
    crop: str = Field(min_length=1)
    season: Literal["Kharif", "Rabi", "Zaid", "Perennial"]
    district: str = Field(min_length=1)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    area_acres: float = Field(gt=0)
    expected_yield_quintals: float = Field(gt=0)
    cost_breakdown: CultivationCostBreakdown
    historical_modal_prices: List[float] = Field(default_factory=list)
    # Only pair prices with years when the caller can prove one aggregate per calendar year.
    historical_price_years: List[int] = Field(default_factory=list)
    confirmed_nearby_area_acres: float = Field(default=0.0, ge=0)
    # Aggregates from authenticated farmer_farms / crop_listings; no farmer PII is passed.
    nearby_registered_farmer_count: int = Field(default=0, ge=0)
    nearby_active_listing_count: int = Field(default=0, ge=0)
    nearby_confirmed_supply_kg: float = Field(default=0.0, ge=0)
    nearby_weighted_farmgate_price_inr_per_kg: Optional[float] = Field(default=None, gt=0)
    historical_district_area_acres: Optional[float] = Field(default=None, ge=0)
    radius_km: float = Field(default=10.0, gt=0, le=100)


class ProfitabilityResult(BaseModel):
    expected_gross_revenue_inr: Optional[float] = None
    total_cultivation_cost_inr: float
    expected_net_return_inr: Optional[float] = None
    break_even_price_inr_per_quintal: float


class RiskAnalysisResponse(BaseModel):
    crop: str
    season: str
    district: str
    area_acres: float
    expected_yield_quintals: float
    model_status: ModelStatusType
    risk_status: Literal["COMPUTED", "INSUFFICIENT_EVIDENCE"]
    profitability: ProfitabilityResult
    probability_below_breakeven: Optional[float] = None
    downside_p10_price: Optional[float] = None
    median_price: Optional[float] = None
    price_volatility_cv: Optional[float] = None
    supply_pressure_note: str
    weather_exposure_status: str
    data_provenance: Dict[str, str]
    data_freshness: str
    confidence: Literal["HIGH", "MODERATE", "LOW", "UNAVAILABLE"]
    limitations: List[str] = Field(default_factory=list)


class CropCompareRequest(BaseModel):
    candidates: List[CropRiskAnalyzeRequest] = Field(min_length=1, max_length=10)


class WhatIfRequest(BaseModel):
    base_request: CropRiskAnalyzeRequest
    yield_multiplier: float = Field(default=1.0, gt=0.1, le=3.0)
    price_override_inr_per_quintal: Optional[float] = Field(default=None, gt=0)
    cost_multiplier: float = Field(default=1.0, gt=0.1, le=3.0)
