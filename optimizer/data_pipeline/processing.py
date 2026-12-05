"""End-to-end processing helper: validate raw mandi records, aggregate, and save interim/processed outputs."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List

from data_pipeline.mandi_aggregation import compute_monthly_aggregates, compute_seasonal_stats
from data_pipeline.validation import ValidationSummary, validate_and_deduplicate_mandi


def process_mandi_records(
    raw_records: List[Dict[str, Any]],
    processed_dir: Path,
) -> ValidationSummary:
    valid, spikes, summary = validate_and_deduplicate_mandi(raw_records)
    processed_dir.mkdir(parents=True, exist_ok=True)
    if valid:
        monthly = compute_monthly_aggregates(valid)
        seasonal = compute_seasonal_stats(monthly)
        monthly.to_csv(processed_dir / "mandi_monthly_aggregates.csv", index=False)
        seasonal.to_csv(processed_dir / "mandi_seasonal_stats.csv", index=False)
    if spikes:
        import json
        with open(processed_dir / "mandi_flagged_spikes.json", "w", encoding="utf-8") as f:
            json.dump(spikes, f, indent=2)
    return summary
