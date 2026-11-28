from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel

FreshnessStatus = Literal["CURRENT", "STALE", "HISTORICAL", "INVALID"]


class MarketObservationInput(BaseModel):
    state: str
    district: str
    market: str
    commodity: str
    variety: Optional[str] = None
    grade: Optional[str] = None
    unit: str = "INR/Quintal"
    arrival_date: Optional[str] = None
    min_price: Optional[float] = None
    max_price: Optional[float] = None
    modal_price: Optional[float] = None
    is_historical: bool = False
    is_stale: bool = False


class DataQualityReport(BaseModel):
    total_records: int
    valid_records: int
    quarantined_records: int
    duplicate_records: int
    stale_records: int
    historical_records: int
    quality_score: float
    issues: List[str]


def validate_market_observations(records: List[Dict[str, Any]]) -> DataQualityReport:
    seen = set()
    valid = 0
    quarantined = 0
    duplicates = 0
    stale = 0
    historical = 0
    issues: List[str] = []

    for idx, rec in enumerate(records):
        try:
            obs = MarketObservationInput(**rec)
        except Exception as exc:
            quarantined += 1
            issues.append(f"Row {idx}: schema error ({exc})")
            continue

        key = (
            obs.state.strip().lower(),
            obs.district.strip().lower(),
            obs.market.strip().lower(),
            obs.commodity.strip().lower(),
            (obs.variety or "").strip().lower(),
            (obs.grade or "").strip().lower(),
            obs.arrival_date or "",
        )
        if key in seen:
            duplicates += 1
        seen.add(key)

        if obs.is_historical:
            historical += 1
        if obs.is_stale:
            stale += 1

        if obs.modal_price is None or obs.modal_price <= 0:
            quarantined += 1
            issues.append(f"Row {idx}: missing or non-positive modal_price")
            continue

        if (
            obs.min_price is not None
            and obs.max_price is not None
            and obs.min_price > obs.max_price
        ):
            quarantined += 1
            issues.append(f"Row {idx}: min_price > max_price")
            continue

        valid += 1

    total = len(records)
    score = round(valid / total, 4) if total > 0 else 0.0
    return DataQualityReport(
        total_records=total,
        valid_records=valid,
        quarantined_records=quarantined,
        duplicate_records=duplicates,
        stale_records=stale,
        historical_records=historical,
        quality_score=score,
        issues=issues[:50],
    )
