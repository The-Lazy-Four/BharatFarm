"""Local supply pressure analysis distinguishing confirmed, historical, and estimated area."""

from __future__ import annotations

from typing import Optional


def assess_local_supply_pressure(
    confirmed_nearby_area_acres: float,
    historical_district_area_acres: Optional[float],
    radius_km: float,
) -> str:
    """Assess supply pressure without inventing demand data or claiming oversupply from area alone."""
    parts = [
        f"Confirmed farmer-reported area within {radius_km} km: {confirmed_nearby_area_acres:.2f} acres."
    ]
    if historical_district_area_acres is not None:
        parts.append(
            f"Official historical district area: {historical_district_area_acres:.2f} acres (not equivalent to individual farm observations)."
        )
    else:
        parts.append("Official historical district area: unavailable.")
    parts.append(
        "Limitation: Regional demand data is unavailable; nearby cultivation alone does not establish market oversupply."
    )
    return " ".join(parts)
