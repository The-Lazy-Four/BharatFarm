# Model Readiness Report

**Date:** 2026-12-05

| Model / Capability | Status | Details |
|---|---|---|
| `mandi_price_forecast` (`optimizer/ml/price_forecasting.py`) | `BASELINE_ONLY` | Serves 3-day moving-average baseline when `< 30` observations; chronological walk-forward validation (`HistGradientBoostingRegressor`) only promotes if MASE < 1.0 over >= 5 folds. |
| `crop_market_risk_empirical` (`optimizer/crop_market_risk/`) | `BASELINE_ONLY` | Empirical break-even and downside P10 analysis; returns `INSUFFICIENT_EVIDENCE` when `< 12` historical modal prices are provided. |
| `ppo_market_policy` / `linucb_market_bandit` (`optimizer/artifacts/registry.json`) | `EXPERIMENTAL_SIMULATION_MODEL` | Trained on synthetic simulator; `rule_baseline` outperforms both on mean net realization (INR 45,182.25 vs 42,470.91 / 42,656.13) and remains the default. |
| `transport_cost_regression` / `spoilage_risk_model` (`optimizer/ml/model_registry.py`) | `BLOCKED_BY_DATA` | 0 training observations; no trained artifacts. |
