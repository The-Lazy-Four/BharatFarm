"""Geographic matching and deduplicated spatial aggregation."""

from __future__ import annotations

from typing import Dict, List
from routing_matrix import haversine_km


def aggregate_nearby_cultivation(
    target_lat: float,
    target_lon: float,
    farm_records: List[Dict],
    radius_km: float = 10.0,
) -> Dict[str, float]:
    """Aggregate nearby crop area within radius_km, never double-counting a farmer_id."""
    seen_farmers = set()
    total_area_acres = 0.0
    farm_count = 0

    for rec in farm_records:
        lat = rec.get("latitude")
        lon = rec.get("longitude")
        area = float(rec.get("cultivated_area", 0.0) or 0.0)
        farmer_id = rec.get("farmer_id") or rec.get("farm_id")
        if lat is None or lon is None or area <= 0:
            continue
        if farmer_id and farmer_id in seen_farmers:
            continue
        dist = haversine_km(target_lat, target_lon, float(lat), float(lon))
        if dist <= radius_km:
            if farmer_id:
                seen_farmers.add(farmer_id)
            total_area_acres += area
            farm_count += 1

    return {
        "radius_km": radius_km,
        "confirmed_area_acres": round(total_area_acres, 4),
        "unique_farm_count": farm_count,
    }
