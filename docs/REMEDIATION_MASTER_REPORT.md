# BharatFarm — Remediation Master Report

**Date:** 2026-12-05  
**Scope:** Full-stack audit and production engineering remediation across `client/`, `server/`, `shared/`, `optimizer/`, `supabase/`, `data/`, `.github/workflows/`.

## 1. Existing Architecture & Baseline Test Status

- **Frontend (`client/`):** React + TypeScript + Vite (`26` unit tests passing).
- **Backend (`server/`):** Node.js + Express + TypeScript + Supabase (`76` unit tests passing).
- **Optimizer (`optimizer/`):** Python 3.13 + FastAPI + OR-Tools + PyTorch/SB3/Gymnasium (`11` unit tests passing).
- **Database (`supabase/migrations/`):** 27 SQL migrations (`001` through `027`).

## 2. Confirmed Defects & Remediation Checklist

| # | Area | Defect / Gap | Status |
|---|---|---|---|
| 1 | `optimizer/requirements.txt` | Missing `pandas`, `scikit-learn`, `joblib`, `stable-baselines3`, `gymnasium`, `torch` | `IN_PROGRESS` |
| 2 | `optimizer/Dockerfile` | Omits `rl/`, `data_pipeline/`, `crop_market_risk/`; runs as root; lacks healthcheck | `PENDING` |
| 3 | `optimizer/main.py` | Missing consistent internal token auth, request IDs, structured logging, input-size limits, safe error handling | `PENDING` |
| 4 | `optimizer/main.py` (`/optimize`, `/optimize-vrp`) | `/optimize` ignores `time_windows_min` & `service_times_min`; `/optimize-vrp` ignores per-vehicle `cost_per_km_inr` & per-vehicle `max_duration_min`, hardcodes `unserved_nodes=[]`, lacks routing matrix provider | `PENDING` |
| 5 | `supabase/migrations/` | `decision_logs` schema incompatibility across `016` vs `018`; missing persistent `farms`, `farm_crops`, `farm_harvests` tables | `PENDING` |
| 6 | `data/` & `optimizer/data_pipeline/` | Missing canonical schemas (`mandi_price.schema.json`), ingestion pipelines (Mandi, Weather, Crop), manifests, and aggregation | `PENDING` |
| 7 | `optimizer/ml/price_forecasting.py` | Only naive last-obs and 3-day SMA; no walk-forward validation, no seasonal/ML candidates, no structured forecast contract | `PENDING` |
| 8 | `optimizer/rl/` & `optimizer/ml/rl_policy.py` | Simulator uses hardcoded profiles; reward & action feasibility need strict validation; fair multi-seed evaluation needed; must be labelled `EXPERIMENTAL_SIMULATION_MODEL` | `PENDING` |
| 9 | `optimizer/crop_market_risk/` | New 3-dataset agricultural intelligence pipeline & risk engine not yet implemented | `PENDING` |
| 10 | `server/` (`cropRisk.controller.ts`, `bookingLifecycle.service.ts`) | Hardcoded mock intention records & fallback in `cropRisk.controller.ts`; `createDecisionLog` disconnected in `bookingLifecycle.service.ts` | `PENDING` |
| 11 | `client/` (`FarmerRegistrationPage.tsx`, `priceRisk.service.ts`) | Uses `localStorage` instead of persistent Supabase/backend API; model status UI needs honest provenance/status | `PENDING` |
| 12 | `.github/workflows/` & `.env.example` | CI workflows need full verification (TS, lint, builds, Node/Python tests, Docker build) | `PENDING` |
