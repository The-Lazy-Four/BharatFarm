# Deployment Readiness Report

**Date:** 2026-12-05

- **Optimizer Packaging (`optimizer/Dockerfile`, `optimizer/requirements.txt`):** Updated to copy `main.py`, `ml/`, `rl/`, `data_pipeline/`, and `crop_market_risk/`, run as non-root `appuser`, expose port `8001`, and include a `HEALTHCHECK`. All runtime dependencies (`numpy`, `pandas`, `scikit-learn`, `joblib`, `ortools`, `fastapi`, `uvicorn`, `httpx`, `pytest`, `gymnasium`, `stable-baselines3`, `torch`) are declared.
- **API Security (`optimizer/main.py`):** `verify_internal_token` now rejects requests with `503` in production (`ENVIRONMENT=production` or `NODE_ENV=production`) if `OPTIMIZER_INTERNAL_TOKEN` is unset. Added `X-Request-ID` middleware, structured logging, and input-size limits (`MAX_VRP_NODES=100`, `MAX_VALIDATE_RECORDS=5000`).
- **Database (`supabase/migrations/028_canonical_farms_and_decision_logs.sql`):** Forward migration reconciles `decision_logs` and adds `farms`, `farm_crops`, and `farm_harvests` with RLS.
