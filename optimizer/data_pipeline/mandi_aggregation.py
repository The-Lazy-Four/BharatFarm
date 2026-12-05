"""Time-series mandi price aggregation (daily, weekly, monthly, MoM, YoY, seasonal)."""

from __future__ import annotations

from typing import List, Optional

import numpy as np
import pandas as pd

from data_pipeline.validation import CanonicalMandiRecord


def records_to_dataframe(records: List[CanonicalMandiRecord]) -> pd.DataFrame:
    if not records:
        return pd.DataFrame(columns=[
            "date", "state", "district", "market", "commodity",
            "modal_price_inr_per_quintal", "min_price_inr_per_quintal",
            "max_price_inr_per_quintal", "arrival_quantity",
        ])
    rows = [r.model_dump() for r in records]
    df = pd.DataFrame(rows)
    df["date"] = pd.to_datetime(df["date"])
    return df.sort_values("date").reset_index(drop=True)


def _weighted_mean(prices: pd.Series, weights: pd.Series) -> Optional[float]:
    mask = weights.notna() & (weights > 0)
    if mask.any():
        return float(np.average(prices[mask], weights=weights[mask]))
    return None


def compute_monthly_aggregates(records: List[CanonicalMandiRecord]) -> pd.DataFrame:
    """Compute monthly market-commodity aggregates, preserving missing arrival quantities as NaN."""
    df = records_to_dataframe(records)
    if df.empty:
        return pd.DataFrame()

    df["year_month"] = df["date"].dt.to_period("M")
    grouped = df.groupby(["state", "district", "market", "commodity", "year_month"], dropna=False)

    rows = []
    for (state, district, market, commodity, ym), grp in grouped:
        w_mean = _weighted_mean(grp["modal_price_inr_per_quintal"], grp["arrival_quantity"])
        arrival_sum = grp["arrival_quantity"].sum(min_count=1)
        rows.append({
            "state": state,
            "district": district,
            "market": market,
            "commodity": commodity,
            "year_month": str(ym),
            "month": ym.month,
            "year": ym.year,
            "obs_count": len(grp),
            "monthly_mean_price": float(grp["modal_price_inr_per_quintal"].mean()),
            "monthly_weighted_mean_price": w_mean,
            "monthly_median_price": float(grp["modal_price_inr_per_quintal"].median()),
            "monthly_min_price": float(grp["min_price_inr_per_quintal"].min()),
            "monthly_max_price": float(grp["max_price_inr_per_quintal"].max()),
            "price_std_dev": float(grp["modal_price_inr_per_quintal"].std(ddof=1)) if len(grp) > 1 else None,
            "monthly_arrival_quantity": float(arrival_sum) if pd.notna(arrival_sum) else None,
        })

    out = pd.DataFrame(rows).sort_values(["market", "commodity", "year_month"]).reset_index(drop=True)
    out["mom_price_change_pct"] = out.groupby(["market", "commodity"])["monthly_mean_price"].pct_change(1) * 100.0
    out["yoy_price_change_pct"] = out.groupby(["market", "commodity"])["monthly_mean_price"].pct_change(12) * 100.0
    return out


def compute_weekly_aggregates(records: List[CanonicalMandiRecord]) -> pd.DataFrame:
    df = records_to_dataframe(records)
    if df.empty:
        return pd.DataFrame()
    df["week_start"] = df["date"].dt.to_period("W").apply(lambda p: p.start_time.date())
    return (
        df.groupby(["market", "commodity", "week_start"], as_index=False)
        .agg(
            weekly_mean_price=("modal_price_inr_per_quintal", "mean"),
            weekly_median_price=("modal_price_inr_per_quintal", "median"),
            weekly_min_price=("min_price_inr_per_quintal", "min"),
            weekly_max_price=("max_price_inr_per_quintal", "max"),
            obs_count=("modal_price_inr_per_quintal", "count"),
        )
        .sort_values(["market", "commodity", "week_start"])
        .reset_index(drop=True)
    )


def compute_seasonal_stats(monthly_df: pd.DataFrame) -> pd.DataFrame:
    if monthly_df.empty:
        return pd.DataFrame()
    return (
        monthly_df.groupby(["market", "commodity", "month"], as_index=False)
        .agg(
            seasonal_mean_price=("monthly_mean_price", "mean"),
            seasonal_median_price=("monthly_median_price", "median"),
            seasonal_min_price=("monthly_min_price", "min"),
            seasonal_max_price=("monthly_max_price", "max"),
            years_observed=("year", "nunique"),
        )
        .sort_values(["market", "commodity", "month"])
        .reset_index(drop=True)
    )
