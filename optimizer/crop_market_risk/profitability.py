"""Deterministic profitability & break-even calculations."""

from __future__ import annotations

from typing import Optional
from crop_market_risk.schemas import CultivationCostBreakdown, ProfitabilityResult


def compute_profitability(
    expected_yield_quintals: float,
    cost_breakdown: CultivationCostBreakdown,
    expected_selling_price_inr_per_quintal: Optional[float],
) -> ProfitabilityResult:
    total_cost = round(cost_breakdown.total_inr, 2)
    break_even = round(total_cost / expected_yield_quintals, 2)
    if expected_selling_price_inr_per_quintal is None or expected_selling_price_inr_per_quintal <= 0:
        return ProfitabilityResult(
            expected_gross_revenue_inr=None,
            total_cultivation_cost_inr=total_cost,
            expected_net_return_inr=None,
            break_even_price_inr_per_quintal=break_even,
        )
    gross = round(expected_yield_quintals * expected_selling_price_inr_per_quintal, 2)
    net = round(gross - total_cost, 2)
    return ProfitabilityResult(
        expected_gross_revenue_inr=gross,
        total_cultivation_cost_inr=total_cost,
        expected_net_return_inr=net,
        break_even_price_inr_per_quintal=break_even,
    )
