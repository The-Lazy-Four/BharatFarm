"""Canonical data validation, deduplication, and spike flagging for mandi records."""

from __future__ import annotations

from datetime import date, datetime
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from pydantic import BaseModel, Field, ValidationError, field_validator


class CanonicalMandiRecord(BaseModel):
    date: date
    state: str = Field(min_length=1)
    district: str = Field(min_length=1)
    market: str = Field(min_length=1)
    commodity: str = Field(min_length=1)
    variety: Optional[str] = None
    grade: Optional[str] = None
    min_price_inr_per_quintal: float = Field(gt=0)
    max_price_inr_per_quintal: float = Field(gt=0)
    modal_price_inr_per_quintal: float = Field(gt=0)
    arrival_quantity: Optional[float] = Field(default=None, ge=0)
    source: str = Field(min_length=1)
    source_record_id: str = Field(min_length=1)
    retrieved_at: datetime

    @field_validator("date")
    @classmethod
    def date_not_future(cls, v: date) -> date:
        if v > date.today():
            raise ValueError("Observation date cannot be in the future.")
        return v

    @field_validator("max_price_inr_per_quintal")
    @classmethod
    def max_gte_min(cls, v: float, info) -> float:
        min_p = info.data.get("min_price_inr_per_quintal")
        if min_p is not None and v < min_p:
            raise ValueError("max_price_inr_per_quintal must be >= min_price_inr_per_quintal.")
        return v


class ValidationSummary(BaseModel):
    total_input: int
    valid_count: int
    rejected_count: int
    duplicate_count: int
    flagged_spike_count: int
    rejection_reasons: Dict[str, int] = Field(default_factory=dict)


def validate_and_deduplicate_mandi(
    raw_records: List[Dict[str, Any]],
    spike_z_threshold: float = 3.5,
) -> Tuple[List[CanonicalMandiRecord], List[Dict[str, Any]], ValidationSummary]:
    """Validate records, deduplicate by (date, market, commodity, variety, source_record_id),
    and flag price spikes for review without removing them."""
    valid: List[CanonicalMandiRecord] = []
    seen_keys = set()
    rejected = 0
    duplicates = 0
    reasons: Dict[str, int] = {}

    for rec in raw_records:
        try:
            parsed = CanonicalMandiRecord(**rec)
        except ValidationError as exc:
            rejected += 1
            key = exc.errors()[0]["msg"] if exc.errors() else "validation_error"
            reasons[key] = reasons.get(key, 0) + 1
            continue

        dedup_key = (
            parsed.date.isoformat(),
            parsed.market.strip().lower(),
            parsed.commodity.strip().lower(),
            (parsed.variety or "").strip().lower(),
            parsed.source_record_id.strip(),
        )
        if dedup_key in seen_keys:
            duplicates += 1
            continue
        seen_keys.add(dedup_key)
        valid.append(parsed)

    flagged_spikes: List[Dict[str, Any]] = []
    if len(valid) >= 5:
        prices = np.array([r.modal_price_inr_per_quintal for r in valid], dtype=float)
        mean_p = float(np.mean(prices))
        std_p = float(np.std(prices))
        if std_p > 0:
            for r in valid:
                z = abs(r.modal_price_inr_per_quintal - mean_p) / std_p
                if z >= spike_z_threshold:
                    flagged_spikes.append({
                        "source_record_id": r.source_record_id,
                        "date": r.date.isoformat(),
                        "market": r.market,
                        "commodity": r.commodity,
                        "modal_price_inr_per_quintal": r.modal_price_inr_per_quintal,
                        "z_score": round(z, 2),
                        "note": "Flagged for review; retained in dataset.",
                    })

    summary = ValidationSummary(
        total_input=len(raw_records),
        valid_count=len(valid),
        rejected_count=rejected,
        duplicate_count=duplicates,
        flagged_spike_count=len(flagged_spikes),
        rejection_reasons=reasons,
    )
    return valid, flagged_spikes, summary
