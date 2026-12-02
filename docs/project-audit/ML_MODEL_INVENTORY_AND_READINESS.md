# ML MODEL INVENTORY AND READINESS

**Critical Finding:** Zero trained ML models exist anywhere in the repository. No `.pkl`, `.joblib`, `.onnx`, `.pt`, `.pth`, or `.cbm` artifacts exist.

## 1. Model Inventory

| Model | Target | Algorithm | Training Pipeline | Dataset | Actual Artifact | Evaluation | Inference Integration | Status |
|---|---|---|---|---|---|---|---|---|
| `mandi_price_forecast` | Modal price (INR/qtl) | Naive last-obs & 3-day SMA (`price_forecasting.py`) | None | None (`0` obs) | None | None | `POST /predict/price` -> `POST /api/smart-mandi/predict-price` (not called by frontend) | **BLOCKED_BY_DATA** (baseline only) |
| `transport_cost_regression` | Trip cost (INR) | Planned `RandomForestRegressor` (`model_registry.py`) | None | None (`0` obs) | None | None | None | **BLOCKED_BY_DATA** |
| `spoilage_risk_model` | Spoilage risk | Planned `GradientBoosting` (`model_registry.py`) | None | None (`0` obs) | None | None | None | **BLOCKED_BY_DATA** |
| `rl_pool_policy` | Pool/route policy | Planned `ContextualBandit / PPO` (`model_registry.py`) | None | None (`0` obs) | None | None | None | **BLOCKED_BY_DATA** |

## 2. Module-by-Module Evidence

- `optimizer/ml/model_registry.py:19-52`: `DEFAULT_MODEL_REGISTRY` hardcodes all 4 models to `status="BLOCKED_BY_DATA"`, `training_observations=0`, `mae=None`, `rmse=None`.
- `optimizer/ml/price_forecasting.py:23-42`: `forecast_price_baseline(req)` requires $\ge 3$ positive finite prices; returns `status="BASELINE_ONLY"` with `prices[-1]` and `np.mean(prices[-3:])`. `horizon_days` is unused.
- `optimizer/ml/data_quality.py:34-96`: Deterministic Pydantic + deduplication validator (`validate_market_observations`).
- `optimizer/requirements.txt`: Missing `numpy` (imported in `price_forecasting.py:2`).
