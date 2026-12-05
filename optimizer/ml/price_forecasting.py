"""Honest, leakage-free price forecasting with chronological walk-forward validation."""

from __future__ import annotations

from datetime import date, timedelta
from typing import Dict, List, Literal, Optional

import numpy as np
import pandas as pd
from pydantic import BaseModel, Field
from sklearn.ensemble import HistGradientBoostingRegressor


class PriceForecastRequest(BaseModel):
    commodity: str
    market: str
    historical_modal_prices: List[float]
    horizon_days: int = Field(default=3, ge=1, le=30)
    historical_dates: Optional[List[date]] = None
    historical_arrivals: Optional[List[Optional[float]]] = None


class ValidationMetrics(BaseModel):
    mae: Optional[float] = None
    rmse: Optional[float] = None
    smape: Optional[float] = None
    mase: Optional[float] = None
    interval_coverage: Optional[float] = None
    folds_evaluated: int = 0


class PriceForecastResponse(BaseModel):
    commodity: str
    market: str
    forecast_date: str
    horizon: int
    predicted_modal_price: Optional[float] = None
    lower_prediction_bound: Optional[float] = None
    upper_prediction_bound: Optional[float] = None
    baseline_price: Optional[float] = None
    # Backward-compatible fields
    status: Literal["BASELINE_ONLY", "ML_VALIDATED", "INSUFFICIENT_DATA"]
    last_observed_price: Optional[float] = None
    moving_average_3d: Optional[float] = None
    model_name: str = "naive_moving_average_baseline"
    model_version: str = "1.0.0"
    validation_metrics: Optional[ValidationMetrics] = None
    data_last_updated: Optional[str] = None
    training_cutoff: Optional[str] = None
    confidence_status: str = "LOW"
    limitations: List[str] = Field(default_factory=list)
    note: str = ""


def _smape(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    denom = np.abs(y_true) + np.abs(y_pred)
    mask = denom > 0
    if not mask.any():
        return 0.0
    return float(np.mean(200.0 * np.abs(y_true[mask] - y_pred[mask]) / denom[mask]))


def _build_lag_features(prices: np.ndarray, arrivals: Optional[np.ndarray] = None) -> pd.DataFrame:
    """Build strictly causal lag features (no future observations)."""
    s = pd.Series(prices, dtype=float)
    df = pd.DataFrame({
        "lag_1": s.shift(1),
        "lag_2": s.shift(2),
        "lag_3": s.shift(3),
        "lag_7": s.shift(7),
        "roll_mean_3": s.shift(1).rolling(3).mean(),
        "roll_mean_7": s.shift(1).rolling(7).mean(),
        "roll_std_7": s.shift(1).rolling(7).std(ddof=0),
        "target": s,
    })
    if arrivals is not None and len(arrivals) == len(prices):
        a = pd.Series(arrivals, dtype=float)
        df["arrival_lag_1"] = a.shift(1)
    return df.dropna().reset_index(drop=True)


def walk_forward_evaluate(prices: np.ndarray, min_train: int = 20) -> ValidationMetrics:
    """Chronological walk-forward validation (never randomly shuffled)."""
    if len(prices) < min_train + 5:
        return ValidationMetrics(folds_evaluated=0)

    df = _build_lag_features(prices)
    if len(df) < 10:
        return ValidationMetrics(folds_evaluated=0)

    feature_cols = [c for c in df.columns if c != "target"]
    preds, actuals, naive_preds = [], [], []
    split_start = max(8, len(df) // 2)

    for i in range(split_start, len(df)):
        X_train = df.iloc[:i][feature_cols].values
        y_train = df.iloc[:i]["target"].values
        X_test = df.iloc[i : i + 1][feature_cols].values
        y_test = df.iloc[i]["target"]

        model = HistGradientBoostingRegressor(max_depth=3, max_iter=50, random_state=42)
        model.fit(X_train, y_train)
        pred = float(model.predict(X_test)[0])
        preds.append(pred)
        actuals.append(float(y_test))
        naive_preds.append(float(df.iloc[i]["lag_1"]))

    y_true = np.array(actuals)
    y_pred = np.array(preds)
    y_naive = np.array(naive_preds)
    mae = float(np.mean(np.abs(y_true - y_pred)))
    rmse = float(np.sqrt(np.mean((y_true - y_pred) ** 2)))
    naive_mae = float(np.mean(np.abs(y_true - y_naive)))
    mase = float(mae / naive_mae) if naive_mae > 0 else None

    return ValidationMetrics(
        mae=round(mae, 2),
        rmse=round(rmse, 2),
        smape=round(_smape(y_true, y_pred), 2),
        mase=round(mase, 3) if mase is not None else None,
        folds_evaluated=len(y_true),
    )


def forecast_price_baseline(req: PriceForecastRequest) -> PriceForecastResponse:
    if req.historical_dates and len(req.historical_dates) == len(req.historical_modal_prices):
        paired = [
            (d, float(p))
            for d, p in zip(req.historical_dates, req.historical_modal_prices)
            if np.isfinite(p) and p > 0
        ]
        # Sort chronologically and deduplicate by keeping the latest observation per date
        dedup: Dict[date, float] = {}
        for d, p in sorted(paired, key=lambda x: x[0]):
            dedup[d] = p
        sorted_dates = sorted(dedup.keys())
        prices = [dedup[d] for d in sorted_dates]
        last_date = sorted_dates[-1] if sorted_dates else date.today()
    else:
        prices = [float(p) for p in req.historical_modal_prices if np.isfinite(p) and p > 0]
        last_date = req.historical_dates[-1] if req.historical_dates else date.today()

    forecast_dt = (last_date + timedelta(days=req.horizon_days)).isoformat()

    if len(prices) < 3:
        return PriceForecastResponse(
            commodity=req.commodity,
            market=req.market,
            forecast_date=forecast_dt,
            horizon=req.horizon_days,
            status="INSUFFICIENT_DATA",
            confidence_status="UNAVAILABLE",
            limitations=["At least 3 valid historical modal prices are required."],
            note="At least 3 valid historical modal prices are required for baseline.",
        )

    last_obs = float(prices[-1])
    ma3 = float(np.mean(prices[-3:]))
    std_recent = float(np.std(prices[-min(len(prices), 14) :], ddof=1)) if len(prices) >= 3 else 0.0
    lower = round(max(0.0, ma3 - 1.645 * std_recent), 2)
    upper = round(ma3 + 1.645 * std_recent, 2)

    limitations = [
        "Prediction intervals are empirical uncertainty bounds, not guaranteed price ranges.",
    ]

    if len(prices) >= 30:
        arr = np.array(prices, dtype=float)
        metrics = walk_forward_evaluate(arr)
        if metrics.mase is not None and metrics.mase < 1.0 and metrics.folds_evaluated >= 5:
            df = _build_lag_features(arr)
            feature_cols = [c for c in df.columns if c != "target"]
            model = HistGradientBoostingRegressor(max_depth=3, max_iter=50, random_state=42)
            model.fit(df[feature_cols].values, df["target"].values)

            # Recursive multi-step forecasting: each predicted step feeds the next step's lags
            history = list(arr)
            ml_pred = float(history[-1])
            for _ in range(req.horizon_days):
                step_df = _build_lag_features(np.array(history, dtype=float))
                # Build feature row for the next unseen step using the tail of history
                s = pd.Series(history, dtype=float)
                next_features = {
                    "lag_1": float(s.iloc[-1]),
                    "lag_2": float(s.iloc[-2]),
                    "lag_3": float(s.iloc[-3]),
                    "lag_7": float(s.iloc[-7]),
                    "roll_mean_3": float(s.iloc[-3:].mean()),
                    "roll_mean_7": float(s.iloc[-7:].mean()),
                    "roll_std_7": float(s.iloc[-7:].std(ddof=0)),
                }
                row_vals = np.array([[next_features[c] for c in feature_cols if c in next_features]], dtype=float)
                ml_pred = float(model.predict(row_vals)[0])
                history.append(max(0.0, ml_pred))

            ml_pred = round(max(0.0, ml_pred), 2)
            horizon_scale = float(np.sqrt(req.horizon_days))
            interval_half_width = 1.645 * (metrics.rmse or std_recent) * horizon_scale
            return PriceForecastResponse(
                commodity=req.commodity,
                market=req.market,
                forecast_date=forecast_dt,
                horizon=req.horizon_days,
                predicted_modal_price=ml_pred,
                lower_prediction_bound=round(max(0.0, ml_pred - interval_half_width), 2),
                upper_prediction_bound=round(ml_pred + interval_half_width, 2),
                baseline_price=round(ma3, 2),
                status="ML_VALIDATED",
                last_observed_price=round(last_obs, 2),
                moving_average_3d=round(ma3, 2),
                model_name="hist_gradient_boosting_lagged",
                model_version="1.0.0",
                validation_metrics=metrics,
                data_last_updated=last_date.isoformat(),
                training_cutoff=last_date.isoformat(),
                confidence_status="MODERATE",
                limitations=limitations,
                note="ML model outperformed naive baseline on chronological walk-forward validation.",
            )
        limitations.append("ML candidate did not consistently beat naive baseline; serving baseline.")

    limitations.append("Insufficient historical depth for validated ML; serving 3-day moving-average baseline.")
    return PriceForecastResponse(
        commodity=req.commodity,
        market=req.market,
        forecast_date=forecast_dt,
        horizon=req.horizon_days,
        predicted_modal_price=round(ma3, 2),
        lower_prediction_bound=lower,
        upper_prediction_bound=upper,
        baseline_price=round(ma3, 2),
        status="BASELINE_ONLY",
        last_observed_price=round(last_obs, 2),
        moving_average_3d=round(ma3, 2),
        model_name="moving_average_3d_baseline",
        model_version="1.0.0",
        data_last_updated=last_date.isoformat(),
        training_cutoff=last_date.isoformat(),
        confidence_status="LOW",
        limitations=limitations,
        note="Baseline only. Not a trained ML forecast.",
    )
