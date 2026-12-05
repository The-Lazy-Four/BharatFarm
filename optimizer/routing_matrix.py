"""Routing matrix provider abstraction (OSRM with explicit Haversine approximate fallback)."""

from __future__ import annotations

import logging
import math
import os
from typing import List, Literal, Optional, Tuple

import httpx
from pydantic import BaseModel, Field

logger = logging.getLogger("bharatfarm.routing_matrix")


class Coordinate(BaseModel):
    lat: float = Field(ge=-90.0, le=90.0)
    lon: float = Field(ge=-180.0, le=180.0)


class RoutingMatrixResult(BaseModel):
    distances_km: List[List[float]]
    durations_min: List[List[float]]
    provider: Literal["osrm", "haversine_approximate"]
    is_approximate: bool
    limitation_note: Optional[str] = None


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def compute_haversine_matrix(
    coords: List[Coordinate],
    avg_speed_kmh: float = 35.0,
    limitation_note: str = "Straight-line Haversine approximation; not actual road distance.",
) -> RoutingMatrixResult:
    n = len(coords)
    distances: List[List[float]] = [[0.0] * n for _ in range(n)]
    durations: List[List[float]] = [[0.0] * n for _ in range(n)]
    for i in range(n):
        for j in range(n):
            if i == j:
                continue
            d = round(haversine_km(coords[i].lat, coords[i].lon, coords[j].lat, coords[j].lon), 3)
            distances[i][j] = d
            durations[i][j] = round((d / max(avg_speed_kmh, 1.0)) * 60.0, 2)
    return RoutingMatrixResult(
        distances_km=distances,
        durations_min=durations,
        provider="haversine_approximate",
        is_approximate=True,
        limitation_note=limitation_note,
    )


def fetch_routing_matrix(
    coords: List[Coordinate],
    osrm_base_url: Optional[str] = None,
    timeout_sec: float = 5.0,
) -> RoutingMatrixResult:
    """Fetch road distance/duration matrix from OSRM, falling back explicitly to Haversine."""
    base_url = (osrm_base_url or os.environ.get("OSRM_BASE_URL", "")).strip().rstrip("/")
    if not base_url:
        return compute_haversine_matrix(
            coords,
            limitation_note="OSRM_BASE_URL not configured; using straight-line Haversine approximation.",
        )

    coord_str = ";".join(f"{c.lon},{c.lat}" for c in coords)
    url = f"{base_url}/table/v1/driving/{coord_str}?annotations=distance,duration"
    try:
        with httpx.Client(timeout=timeout_sec) as client:
            resp = client.get(url)
            resp.raise_for_status()
            data = resp.json()
        if data.get("code") != "Ok" or "distances" not in data or "durations" not in data:
            raise ValueError(f"Unexpected OSRM response: {data.get('code')}")
        distances_km = [[round((val or 0.0) / 1000.0, 3) for val in row] for row in data["distances"]]
        durations_min = [[round((val or 0.0) / 60.0, 2) for val in row] for row in data["durations"]]
        return RoutingMatrixResult(
            distances_km=distances_km,
            durations_min=durations_min,
            provider="osrm",
            is_approximate=False,
        )
    except Exception as exc:
        logger.warning("OSRM routing matrix failed (%s); falling back to Haversine approximate.", exc)
        return compute_haversine_matrix(
            coords,
            limitation_note=f"OSRM request failed ({type(exc).__name__}); using straight-line Haversine approximation.",
        )
