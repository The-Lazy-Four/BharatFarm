"""
Safe RL/Bandit Inference Wrapper with Deterministic Safety Layer.
"""
from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

import numpy as np
from pydantic import BaseModel, Field

ARTIFACTS_DIR = Path(__file__).resolve().parent.parent / "artifacts"


class CandidateMarketInput(BaseModel):
    market_id: str
    market_name: str
    modal_price_per_kg_inr: float = Field(gt=0)
    road_distance_km: float = Field(ge=0)
    road_duration_min: float = Field(ge=0)
    estimated_transport_cost_inr: float = Field(ge=0)
    # Combined loading/unloading, market fee, packaging and other known costs.
    additional_costs_inr: float = Field(default=0.0, ge=0)
    # Estimated quantity loss from handling/spoilage, expressed as a percentage.
    spoilage_percent: float = Field(default=0.0, ge=0, le=100)
    pool_available: bool = False
    pool_remaining_kg: float = 0.0
    pool_utilization: float = 0.0
    transporter_available: bool = True
    is_road_accessible: bool = True
    has_valid_price: bool = True


class MarketRecommendationRequest(BaseModel):
    request_id: Optional[str] = None
    farmer_id: str
    crop: str
    quantity_kg: float = Field(gt=0)
    inventory_age_days: float = 0.0
    weather_risk: float = 0.1
    candidates: List[CandidateMarketInput] = Field(min_length=1)
    prefer_model: str = "rule_baseline"


class MarketRecommendationResponse(BaseModel):
    request_id: str
    model_name: str
    model_version: str
    model_mode: str
    dataset_type: str
    fallback_used: bool
    recommended_market_id: Optional[str] = None
    recommended_market_name: Optional[str] = None
    expected_net_realization_inr: Optional[float] = None
    reason: str
    feasible_market_ids: List[str] = []
    rejected_markets: List[Dict[str, str]] = []
    inference_latency_ms: float


def _is_feasible(c: CandidateMarketInput, qty_kg: float) -> Tuple[bool, str]:
    if not c.is_road_accessible:
        return False, "INACCESSIBLE_ROAD"
    if not c.has_valid_price or c.modal_price_per_kg_inr <= 0:
        return False, "INVALID_PRICE"
    if c.pool_available and c.pool_remaining_kg >= qty_kg:
        return True, "OK_POOL"
    if c.transporter_available:
        return True, "OK_TRANSPORTER"
    return False, "NO_TRANSPORT_OR_POOL_CAPACITY"


def recommend_market(req: MarketRecommendationRequest) -> MarketRecommendationResponse:
    t0 = time.perf_counter()
    req_id = req.request_id or f"rec-{int(time.time() * 1000)}"

    feasible: List[CandidateMarketInput] = []
    rejected: List[Dict[str, str]] = []
    for c in req.candidates:
        ok, reason = _is_feasible(c, req.quantity_kg)
        if ok:
            feasible.append(c)
        else:
            rejected.append({"market_id": c.market_id, "reason": reason})

    if not feasible:
        return MarketRecommendationResponse(
            request_id=req_id,
            model_name="safety_layer",
            model_version="1.0.0",
            model_mode="RULE_BASELINE",
            dataset_type="DETERMINISTIC_RULE",
            fallback_used=True,
            reason="No feasible market candidates passed deterministic safety constraints.",
            feasible_market_ids=[],
            rejected_markets=rejected,
            inference_latency_ms=round((time.perf_counter() - t0) * 1000, 2),
        )

    # Compare net realization after estimated quantity loss and all supplied costs.
    # Missing cost data must be handled by the caller's eligibility gate; zero here
    # means the caller explicitly has no additional cost to report.
    def net_inr(c: CandidateMarketInput) -> float:
        sellable_kg = req.quantity_kg * (1.0 - c.spoilage_percent / 100.0)
        return (
            sellable_kg * c.modal_price_per_kg_inr
            - c.estimated_transport_cost_inr
            - c.additional_costs_inr
        )

    best_rule = max(feasible, key=net_inr)
    model_name = "rule_baseline"
    model_version = "1.0.0"
    model_mode = "RULE_BASELINE"
    dataset_type = "DETERMINISTIC_RULE"
    fallback_used = False
    chosen = best_rule
    reason = (
        f"Selected {chosen.market_name} with highest estimated net realization "
        f"(INR {net_inr(chosen):.2f}) after estimated spoilage and supplied costs."
    )

    # Try PPO model if requested and artifact exists
    ppo_path = ARTIFACTS_DIR / "ppo_market_policy.zip"
    if req.prefer_model == "ppo_market_policy" and ppo_path.exists():
        try:
            from stable_baselines3 import PPO

            model = PPO.load(str(ppo_path))
            # Build 16-dim observation from top-3 feasible candidates
            top3 = (feasible + [feasible[0]] * 3)[:3]
            obs = np.array(
                [
                    min(5.0, req.quantity_kg / 5000.0),
                    min(5.0, req.inventory_age_days / 7.0),
                    0.2,
                    req.weather_risk,
                    1.0,
                    *[m.modal_price_per_kg_inr / 60.0 for m in top3],
                    *[m.road_distance_km / 120.0 for m in top3],
                    *[m.estimated_transport_cost_inr / 5000.0 for m in top3],
                    max((m.pool_utilization for m in top3 if m.pool_available), default=0.0),
                    len(feasible) / max(1, len(req.candidates)),
                ],
                dtype=np.float32,
            )
            act, _ = model.predict(obs, deterministic=True)
            act_idx = int(act)
            if 0 <= act_idx < len(feasible):
                chosen = feasible[act_idx]
            else:
                chosen = best_rule
            model_name = "ppo_market_policy"
            model_version = "1.0.0-sim"
            model_mode = "EXPERIMENTAL_SIMULATION_MODEL"
            dataset_type = "SIMULATION-TRAINED"
            reason = (
                f"PPO (SIMULATION-TRAINED) selected {chosen.market_name} "
                f"(net realization INR {net_inr(chosen):.2f} after estimated spoilage and supplied costs, "
                f"pool={'yes' if chosen.pool_available else 'no'})."
            )
        except Exception:
            fallback_used = True
            chosen = best_rule
            reason = (
                f"Fallback to rule_baseline: selected {chosen.market_name} "
                f"(net realization INR {net_inr(chosen):.2f} after estimated spoilage and supplied costs)."
            )
    elif req.prefer_model == "ppo_market_policy":
        fallback_used = True

    return MarketRecommendationResponse(
        request_id=req_id,
        model_name=model_name,
        model_version=model_version,
        model_mode=model_mode,
        dataset_type=dataset_type,
        fallback_used=fallback_used,
        recommended_market_id=chosen.market_id,
        recommended_market_name=chosen.market_name,
        expected_net_realization_inr=round(net_inr(chosen), 2),
        reason=reason,
        feasible_market_ids=[m.market_id for m in feasible],
        rejected_markets=rejected,
        inference_latency_ms=round((time.perf_counter() - t0) * 1000, 2),
    )
