# PYTHON OPTIMIZER AUDIT (`optimizer/`)

## 1. API Endpoints (`optimizer/main.py`)

| Endpoint | Handler | Auth | Validation / Error Handling | Tests |
|---|---|---|---|---|
| `GET /health` | `health()` (`79-81`) | None | Returns static ok + `ortools-vrp-v2.0.0` | None |
| `GET /models/status` | `models_status()` (`84-86`) | None | Dumps `DEFAULT_MODEL_REGISTRY` | None |
| `POST /data/validate` | `data_validate()` (`89-91`) | None | `validate_market_observations()` | None |
| `POST /predict/price` | `predict_price()` (`94-96`) | None | `forecast_price_baseline()` | None |
| `POST /optimize-vrp` | `optimize_vrp()` (`99-232`) | None | Returns HTTP 200 `INFEASIBLE` on mismatch/capacity; missing bounds checks on `depot_index`, `pickup_delivery_pairs`, `time_windows_min` | **None** |
| `POST /optimize` | `optimize()` (`235-294`) | None | Returns HTTP 200 `INFEASIBLE` on mismatch/capacity | 3 tests in `test_optimizer.py` |

## 2. OR-Tools & Packaging Defects

1. **Broken `optimizer/Dockerfile:7`**: Runs `COPY main.py .` and omits `COPY ml/ ./ml/`, which fails on `main.py:7-9` imports.
2. **Missing `numpy` in `optimizer/requirements.txt`**: Imported by `optimizer/ml/price_forecasting.py:2`.
3. **`/optimize` ignores `time_windows_min` and `service_times_min`**: `OptimizeRequest` defines them (`20-21`), but `optimize()` never adds a `"Time"` dimension. `test_optimizer.py:33-59` (`test_time_window_violation_returns_infeasible`) expects `"INFEASIBLE"` but `/optimize` returns `"OPTIMIZED"`.
4. **`/optimize-vrp` gaps**: `VehicleSpec.cost_per_km_inr` (`40`) is unused; `max_duration_min` is only enforced as `max(v.max_duration_min)` globally, not per vehicle; `unserved_nodes` is hardcoded `[]` (`231`).
5. **No OSRM or Haversine**: `optimizer/` expects precomputed `distances_km` and `durations_min` matrices.
6. **Local execution**: `pytest` is not installed in the local Windows environment (`CommandNotFoundException`).
