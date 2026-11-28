from typing import List
from pydantic import BaseModel


class RLStateSnapshot(BaseModel):
    farmer_id: str
    available_capacity_quintals: float
    candidate_market_count: int
    weather_risk_score: float


class RLRewardBreakdown(BaseModel):
    farmer_net_realization_inr: float
    transport_cost_penalty_inr: float
    spoilage_penalty_inr: float
    delay_penalty_inr: float
    total_reward: float


def compute_farmer_reward(
    net_realization_inr: float,
    transport_cost_inr: float,
    spoilage_inr: float = 0.0,
    delay_penalty_inr: float = 0.0,
) -> RLRewardBreakdown:
    total = round(
        net_realization_inr - transport_cost_inr - spoilage_inr - delay_penalty_inr,
        2,
    )
    return RLRewardBreakdown(
        farmer_net_realization_inr=round(net_realization_inr, 2),
        transport_cost_penalty_inr=round(transport_cost_inr, 2),
        spoilage_penalty_inr=round(spoilage_inr, 2),
        delay_penalty_inr=round(delay_penalty_inr, 2),
        total_reward=total,
    )
