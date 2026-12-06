"""Local-data-backed, leakage-safe mandi price forecasting.

The model prefers caller-supplied dated observations. If absent, it reads the local
West Bengal mandi Parquet/CSV dataset. Forecasts are recursively generated for the
requested horizon; no future prices are invented as observations.
"""
from __future__ import annotations

from datetime import date, timedelta
from typing import Dict, List, Literal, Optional

import numpy as np
import pandas as pd
from pydantic import BaseModel, Field
try:
    from sklearn.ensemble import HistGradientBoostingRegressor
except ModuleNotFoundError:  # Optional ML dependency; moving-average forecasts remain available.
    HistGradientBoostingRegressor = None  # type: ignore[assignment,misc]

from crop_market_risk.local_data import load_local_market_history


class PriceForecastRequest(BaseModel):
    commodity: str
    market: str
    historical_modal_prices: List[float] = Field(default_factory=list)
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
    status: Literal["BASELINE_ONLY", "ML_VALIDATED", "INSUFFICIENT_DATA"]
    last_observed_price: Optional[float] = None
    moving_average_3d: Optional[float] = None
    model_name: str = "naive_moving_average_baseline"
    model_version: str = "1.1.0"
    validation_metrics: Optional[ValidationMetrics] = None
    data_last_updated: Optional[str] = None
    training_cutoff: Optional[str] = None
    confidence_status: str = "LOW"
    data_source: str = "caller_supplied"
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


def _next_feature_row(history: List[float]) -> np.ndarray:
    if len(history) < 7:
        raise ValueError("At least seven observations are required for lagged ML prediction.")
    arr = np.asarray(history, dtype=float)
    return np.asarray([[
        arr[-1], arr[-2], arr[-3], arr[-7],
        float(np.mean(arr[-3:])),
        float(np.mean(arr[-7:])),
        float(np.std(arr[-7:], ddof=0)),
    ]], dtype=float)


def _recursive_moving_average(prices: List[float], horizon: int) -> List[float]:
    history = list(prices)
    forecasts = []
    for _ in range(horizon):
        prediction = float(np.mean(history[-3:]))
        forecasts.append(prediction)
        history.append(prediction)
    return forecasts


def walk_forward_evaluate(prices: np.ndarray, min_train: int = 20) -> ValidationMetrics:
    """Chronological walk-forward validation (never randomly shuffled)."""
    if HistGradientBoostingRegressor is None or len(prices) < min_train + 5:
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
        preds.append(float(model.predict(X_test)[0]))
        actuals.append(float(y_test))
        naive_preds.append(float(df.iloc[i]["lag_1"]))

    y_true = np.asarray(actuals)
    y_pred = np.asarray(preds)
    y_naive = np.asarray(naive_preds)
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
    prices: List[float]
    dates: List[date]
    data_source = "caller_supplied"
    market_label = req.market
    if req.historical_dates and len(req.historical_dates) == len(req.historical_modal_prices):
        paired = [
            (d, float(p))
            for d, p in zip(req.historical_dates, req.historical_modal_prices)
            if np.isfinite(p) and p > 0
        ]
        dedup: Dict[date, float] = {}
        for d, p in sorted(paired, key=lambda x: x[0]):
            dedup[d] = p
        dates = sorted(dedup.keys())
        prices = [dedup[d] for d in dates]
    elif req.historical_modal_prices:
        prices = [float(p) for p in req.historical_modal_prices if np.isfinite(p) and p > 0]
        dates = list(req.historical_dates or [])[-len(prices):]
    else:
        local = load_local_market_history(req.commodity, req.market)
        if local.get("available"):
            prices = [float(p) for p in local["prices"] if np.isfinite(p) and p > 0]
            dates = [date.fromisoformat(d) for d in local["dates"]]
            data_source = f"local:{local.get('source', 'mandi_dataset')}"
            market_label = local.get("market_label", req.market)
        else:
            prices, dates = [], []

    last_date = dates[-1] if dates else date.today()
    forecast_dt = (last_date + timedelta(days=req.horizon_days)).isoformat()
    if len(prices) < 3:
        return PriceForecastResponse(
            commodity=req.commodity,
            market=market_label,
            forecast_date=forecast_dt,
            horizon=req.horizon_days,
            status="INSUFFICIENT_DATA",
            confidence_status="UNAVAILABLE",
            data_source=data_source,
            limitations=[
                "At least three valid historical modal-price observations are required.",
                "No matching local market/commodity history was found if caller-supplied history was empty.",
            ],
            note="No usable historical price series is available for this market and commodity.",
        )

    last_obs = float(prices[-1])
    ma3 = float(np.mean(prices[-3:]))
    recent_std = float(np.std(prices[-min(len(prices), 14):], ddof=1)) if len(prices) >= 3 else 0.0
    metrics = None
    limitations = [
        "Prediction bounds are empirical uncertainty ranges, not guaranteed market prices.",
        "Daily mandi prices can be irregular and serially correlated; validate market coverage before operational use.",
    ]

    ml_model = None
    if HistGradientBoostingRegressor is not None and len(prices) >= 365:
        metrics = walk_forward_evaluate(np.asarray(prices, dtype=float))
        # Promote only when the lagged ML candidate beats the naive lag-1 baseline by >=5%.
        if metrics.mase is not None and metrics.mase <= 0.95 and metrics.folds_evaluated >= 5:
            feature_df = _build_lag_features(np.asarray(prices, dtype=float))
            feature_cols = [c for c in feature_df.columns if c != "target"]
            ml_model = HistGradientBoostingRegressor(max_depth=3, max_iter=50, random_state=42)
            ml_model.fit(feature_df[feature_cols].values, feature_df["target"].values)
        else:
            limitations.append("ML candidate did not beat the naive baseline by the required 5%; serving the moving-average baseline.")
    else:
        limitations.append("Fewer than 365 daily observations; insufficient depth for a full seasonal cycle and chronological ML validation.")

    if ml_model is not None:
        recursive_history = list(prices)
        recursive_forecasts = []
        for _ in range(req.horizon_days):
            row = _next_feature_row(recursive_history)
            prediction = max(0.0, float(ml_model.predict(row)[0]))
            recursive_forecasts.append(prediction)
            recursive_history.append(prediction)
        prediction = recursive_forecasts[-1]
        uncertainty = (metrics.rmse if metrics and metrics.rmse is not None else recent_std) * np.sqrt(req.horizon_days)
        return PriceForecastResponse(
            commodity=req.commodity,
            market=market_label,
            forecast_date=forecast_dt,
            horizon=req.horizon_days,
            predicted_modal_price=round(prediction, 2),
            lower_prediction_bound=round(max(0.0, prediction - 1.645 * uncertainty), 2),
            upper_prediction_bound=round(prediction + 1.645 * uncertainty, 2),
            baseline_price=round(_recursive_moving_average(prices, req.horizon_days)[-1], 2),
            status="ML_VALIDATED",
            last_observed_price=round(last_obs, 2),
            moving_average_3d=round(ma3, 2),
            model_name="hist_gradient_boosting_recursive_lags",
            model_version="1.1.0",
            validation_metrics=metrics,
            data_last_updated=last_date.isoformat(),
            training_cutoff=last_date.isoformat(),
            confidence_status="MODERATE",
            data_source=data_source,
            limitations=limitations,
            note="Recursive ML forecast; each forecast step becomes an input to the next step.",
        )

    recursive = _recursive_moving_average(prices, req.horizon_days)
    prediction = recursive[-1]
    uncertainty = 1.645 * recent_std * np.sqrt(req.horizon_days)
    return PriceForecastResponse(
        commodity=req.commodity,
        market=market_label,
        forecast_date=forecast_dt,
        horizon=req.horizon_days,
        predicted_modal_price=round(prediction, 2),
        lower_prediction_bound=round(max(0.0, prediction - uncertainty), 2),
        upper_prediction_bound=round(prediction + uncertainty, 2),
        baseline_price=round(prediction, 2),
        status="BASELINE_ONLY",
        last_observed_price=round(last_obs, 2),
        moving_average_3d=round(ma3, 2),
        model_name="recursive_moving_average_3d_baseline",
        model_version="1.1.0",
        validation_metrics=metrics,
        data_last_updated=last_date.isoformat(),
        training_cutoff=last_date.isoformat(),
        confidence_status="LOW",
        data_source=data_source,
        limitations=limitations,
        note="Local historical series loaded; recursive moving-average baseline is served.",
    )
