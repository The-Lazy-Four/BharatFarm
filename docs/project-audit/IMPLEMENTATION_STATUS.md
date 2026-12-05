# BharatFarm — Implementation Status Audit

**Audit Date:** 2026-12-05  
**Branch:** `main`  
**Baseline Verification:**
- `npm run build` (`shared`, `client`, `server`): **PASS**
- `optimizer/.venv/Scripts/python.exe -m pytest tests -q` (from `optimizer/`): **14 passed**
- `npm test --workspace=client`: **5 test files, 27 passed**

---

## 1. Unified Single-Service Runtime & Deployment (`render.yaml`, `server/`)

- **Current Implementation:** `render.yaml` configures `runtime: node`, `buildCommand: npm ci && npm run build`, `startCommand: npm run start`, `healthCheckPath: /api/health`. `server/src/app.ts` serves `client/dist` static assets and SPA fallback.
- **Defects:** `render.yaml` does not install Python dependencies (`optimizer/requirements.txt`), and `server/src/server.ts` does not spawn or manage the internal Python FastAPI process (`uvicorn main:app --host 127.0.0.1 --port 8001`).
- **Changes Required:**
  - Add Python process lifecycle manager in `server/src/services/optimizerProcess.service.ts` (spawn `uvicorn` on `127.0.0.1:8001`, readiness check, graceful shutdown on `SIGTERM`/`SIGINT`).
  - Update `render.yaml` buildCommand to install Python dependencies if `python3`/`pip` is available, and document single-service Render deployment.
- **Status:** Pending implementation.

## 2. Backend & Database Integration (`server/src/`, `supabase/migrations/`)

- **Current Implementation:** Migrations `001` through `027` exist. `server/src/routes/farmer.routes.ts` and `cropRisk.routes.ts` exist.
- **Defects:** `server/src/controllers/cropRisk.controller.ts` contains `MOCK_INTENTION_DB` and `buildFallbackMock` used as fallbacks.
- **Changes Required:**
  - Isolate `DEMO_MODE` (`APP_DEMO_MODE=true` / `USE_MOCK_DATA=true`) from `LIVE_MODE` (`false`), ensuring live mode never falls back to `MOCK_INTENTION_DB` or `buildFallbackMock`.
  - Expose `/api/models/registry` and `/api/models/health` in Node to serve `optimizer/artifacts/registry.json` and live Python optimizer health/inference status.
- **Status:** Pending implementation.

## 3. Data Acquisition Pipelines (`optimizer/data_pipeline/`)

- **Current Implementation:** `weather_ingestion.py`, `mandi_aggregation.py`, `validation.py`, `manifest.py` exist. Manifests in `data/manifests/` include `agmarknet_mandi.json`, `open_meteo_weather.json`, `osm_eastern_india.json`, `weather_open_meteo_manifest.json`.
- **Changes Required:** Verify manifest completeness, data-quality reporting, and honest `API_KEY_NOT_CONFIGURED` / `BLOCKED_BY_DATA` status handling.
- **Status:** Pending verification.

## 4. Price Risk / Crop Market Risk Model Family (`optimizer/crop_market_risk/`, `optimizer/ml/`)

- **Current Implementation:** `profitability.py`, `risk_engine.py`, `weather_analysis.py`, `supply_analysis.py`, `price_forecasting.py`, and `router.py` exist and pass unit tests.
- **Changes Required:** Ensure `optimizer/artifacts/registry.json` registers the Crop Market Risk & Price Forecasting models alongside the RL models, and expose their outputs in the UI.
- **Status:** Pending registry & UI integration.

## 5. Logistics & RL Model Family (`optimizer/rl/`, `optimizer/routing_matrix.py`)

- **Current Implementation:** `ppo_market_policy.zip`, `linucb_bandit.npz`, and `rule_baseline` are registered in `optimizer/artifacts/registry.json` with SHA-256 checksums and simulation evaluation metrics (`rule_baseline` has highest mean net realization: ₹45,182.25 vs LinUCB ₹42,656.13 and PPO ₹42,470.91).
- **Changes Required:** Ensure `rule_baseline` is the production default, SHA-256 checksums are verified, and outputs are displayed in the Model Intelligence Center.
- **Status:** Pending UI integration.

## 6. AI Model Intelligence Center (`client/src/`)

- **Current Implementation:** `BeforeYouSowPage` (`/sih/price-risk`), `ClimateRiskPage` (`/sih/climate-risk`), and Smart Mandi exist, but there is no unified **AI Model Intelligence Center** showing all registered models, their families, artifacts, checksums, validation metrics, and live inference.
- **Changes Required:**
  - Create `client/src/modules/sih/pages/ModelIntelligencePage.tsx` (or `client/src/app/pages/ModelIntelligencePage.tsx`).
  - Add route `/sih/models` (and `/models` alias) in `client/src/app/router.tsx` and navigation link in the sidebar/header.
- **Status:** Pending implementation.
