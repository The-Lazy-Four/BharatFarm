"""Multi-crop comparison exposing trade-offs."""

from __future__ import annotations

from typing import List
from pydantic import BaseModel

from crop_market_risk.risk_engine import analyze_crop_risk
from crop_market_risk.schemas import CropCompareRequest, RiskAnalysisResponse


class CropComparisonItem(BaseModel):
    rank: int
    analysis: RiskAnalysisResponse
    tradeoff_note: str


class CropComparisonResponse(BaseModel):
    comparisons: List[CropComparisonItem]
    note: str = "Crops are compared on downside exposure and expected net return; highest profit is not always lowest risk."


def compare_crops(req: CropCompareRequest) -> CropComparisonResponse:
    analyses = [analyze_crop_risk(c) for c in req.candidates]
    # Sort by lowest probability_below_breakeven first (if available), then highest expected_net_return
    def sort_key(a: RiskAnalysisResponse):
        prob = a.probability_below_breakeven if a.probability_below_breakeven is not None else 1.0
        net = a.profitability.expected_net_return_inr if a.profitability.expected_net_return_inr is not None else -1e12
        return (prob, -net)

    ranked = sorted(analyses, key=sort_key)
    items = []
    for idx, a in enumerate(ranked, start=1):
        if a.risk_status == "INSUFFICIENT_EVIDENCE":
            note = "Insufficient historical price observations to rank risk reliably."
        else:
            note = f"Break-even prob={a.probability_below_breakeven:.1%}, expected net=INR {a.profitability.expected_net_return_inr}."
        items.append(CropComparisonItem(rank=idx, analysis=a, tradeoff_note=note))
    return CropComparisonResponse(comparisons=items)
