"""Local supply context with explicit separation of registered farms and active listings."""
from __future__ import annotations

from typing import Optional

def assess_local_supply_pressure(
    confirmed_nearby_area_acres: float,
    historical_district_area_acres: Optional[float],
    radius_km: float,
    registered_farmer_count: int = 0,
    active_listing_count: int = 0,
    confirmed_supply_kg: float = 0.0,
    weighted_farmgate_price_inr_per_kg: Optional[float] = None,
    geographic_resolution: str = "unknown",
) -> str:
    parts = [
        f"Geographic resolution: {geographic_resolution}.",
        f"Confirmed crop-specific nearby area: {confirmed_nearby_area_acres:.2f} acres within {radius_km:.1f} km."
    ]
    if registered_farmer_count:
        parts.append(f"{registered_farmer_count} registered farmer profile(s) report this crop in the selected area.")
    else:
        parts.append("No registered farmer crop-presence records were matched.")
    if active_listing_count:
        parts.append(
            f"{active_listing_count} active crop listing(s) report {confirmed_supply_kg:.1f} kg available supply."
        )
    else:
        parts.append("No active crop listings were matched; registered farms are not assumed to be selling.")
    if weighted_farmgate_price_inr_per_kg is not None:
        parts.append(
            f"Quantity-weighted farmer-reported farmgate offer: ₹{weighted_farmgate_price_inr_per_kg:.2f}/kg "
            f"(indicative listing price, not an executed transaction)."
        )
    if historical_district_area_acres is not None:
        parts.append(
            f"Latest official historical district crop area: {historical_district_area_acres:.2f} acres "
            "(DES/UPAg APY; not current-season planted area)."
        )
    else:
        parts.append("Official historical district crop area: unavailable.")
    parts.append(
        "Limitation: active listings are a snapshot of offered produce, not total future harvest; "
        "registered crop presence is not proof of current planting. Neither alone establishes market oversupply."
    )
    return " ".join(parts)
