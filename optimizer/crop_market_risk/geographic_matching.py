"""Geographic matching and deduplicated spatial aggregation."""

from __future__ import annotations

from typing import Dict, List
from routing_matrix import haversine_km


def aggregate_nearby_cultivation(
    target_lat: float,
    target_lon: float,
    farm_records: List[Dict],
    radius_km: float = 10.0,
    min_farms_privacy: int = 5,
) -> Dict[str, object]:
    """Aggregate nearby crop area within radius_km by farm_crop_id/farm_id (allows multiple farms per farmer)."""
    seen_records = set()
    distinct_farms = set()
    total_area_acres = 0.0

    for rec in farm_records:
        lat = rec.get("latitude")
        lon = rec.get("longitude")
        area = float(rec.get("cultivated_area", 0.0) or 0.0)
        record_id = rec.get("farm_crop_id") or rec.get("farm_id") or rec.get("farmer_id")
        farm_id = rec.get("farm_id") or record_id
        if lat is None or lon is None or area <= 0:
            continue
        if record_id and record_id in seen_records:
            continue
        dist = haversine_km(target_lat, target_lon, float(lat), float(lon))
        if dist <= radius_km:
            if record_id:
                seen_records.add(record_id)
            if farm_id:
                distinct_farms.add(farm_id)
            total_area_acres += area

    farm_count = len(distinct_farms) if distinct_farms else len(seen_records)
    privacy_met = farm_count >= min_farms_privacy
    return {
        "radius_km": radius_km,
        "confirmed_area_acres": round(total_area_acres, 4),
        "unique_farm_count": farm_count,
        "privacy_threshold_met": privacy_met,
    }
