# BHARATFARM — COMPLETE PROJECT MASTER AUDIT

**Audit Date:** 2026-12-02  
**Audit Type:** Read-Only, Evidence-Based, Full-Repository Master Audit  
**Repository:** `d:\Development\Projects\TEAM PROJECTS\BF\BharatFarm`  
**Actual Git Branch:** `main` (ahead of reported `full-ml-rl-logics-maths-algo-integration` which was merged at `f7fe32d`)  
**Actual HEAD Commit:** `afffc72` ("Fix")  
**Working Tree:** Clean (no uncommitted changes)

---

## 1. Executive Verdict

**Verdict: PARTIALLY INTEGRATED PLATFORM**

BharatFarm has a working TypeScript monorepo build (`shared`, `client`, `server`), a solid `Decimal.js`-based `NetProfitService` with largest-remainder paise allocation, an AGMARKNET live price fetcher, and a Python FastAPI + OR-Tools VRP service. However, it is **not** a complete end-to-end operational platform:

1. **Zero trained ML models & zero RL**: All 4 models in `optimizer/ml/model_registry.py` are hardcoded `BLOCKED_BY_DATA` (`training_observations=0`). `price_forecasting.py` only implements naive last-value and 3-day moving-average baselines. `rl_policy.py` is only a Pydantic schema + deterministic `compute_farmer_reward()` function—no simulator, no policy, no training.
2. **Broken clean-start database migrations**: `supabase/migrations/` has duplicate prefixes (`017_*`, `019_*`), `017_add_missing_operational_tables.sql` references `018` tables before `018` runs, and `016` vs `018` define incompatible schemas for `sale_records`, `farmer_payouts`, `decision_logs`, and `trip_stops`. `supabase/config.toml` is missing.
3. **Disconnected Farmer-to-Payout workflow**: The React frontend (`client/src/`) has **zero** UI for `/api/pools/*`, `/api/logistics/*`, `/api/transporter/*`, `/api/sales/*`, `/api/smart-mandi/predict-price`, `/api/smart-mandi/models/status`, or admin sync. A real farmer cannot complete the 25-stage workflow today.
4. **Authoritative in-memory state**: Insurance claims (`claimsStore`), Sahayak call/WhatsApp sessions, and SmartMandi matching/notifications (`SmartMandiMatchingService`) use in-memory `Map`s/arrays rather than persistent database tables.

---

## 2. Repository & Git State

| Item | Reported | Actual Observed |
|---|---|---|
| Branch | `full-ml-rl-logics-maths-algo-integration` | `main` (merged `f7fe32d`) |
| HEAD Commit | `d49478f` | `afffc72` ("Fix") |
| Working Tree | Unverified | Clean (`nothing to commit, working tree clean`) |
| Workspaces | `shared`, `client`, `server` | `shared`, `client`, `server` (`package.json`) + standalone `optimizer/` + `supabase/` |
| CI Workflows | Python + Supabase | `.github/workflows/python-optimizer-ci.yml`, `.github/workflows/supabase-db-tests.yml` |

---

## 3. Project Completion Scorecard (Evidence-Based)

Scoring rubric: `COMPLETE AND VERIFIED = 1.0`, `IMPLEMENTED BUT NOT VERIFIED = 0.5`, `PARTIALLY IMPLEMENTED = 0.25`, `SCAFFOLD ONLY = 0.1`, `BLOCKED BY DATA / ENVIRONMENT / BROKEN / NOT IMPLEMENTED = 0.0`.

| Category | Score (%) | Basis |
|---|---|---|
| 1. Product Functionality | 28.0% | Core mandi prices & net profit APIs exist; shared logistics, transporter, sales, payout UIs missing |
| 2. Mathematical Correctness | 62.5% | `NetProfitService` (`Decimal.js`, largest-remainder) is strong; `CostAllocationService`/`MarketSelectionService` use float; `INR/Kg`/`INR/MT` unit bug in `compareMarkets`; break-even circularity |
| 3. Data Engineering | 35.0% | AGMARKNET `9ef84268-d588-465a-a308-a864a43d0070` live fetch works; no cron scheduler; `persistSnapshots` silent error; Open-Meteo has no timeout/cache and falsy-zero bug |
| 4. ML Readiness | 25.0% | `data_quality.py` and `model_registry.py` schemas exist; `numpy` missing from `requirements.txt`; no training pipeline |
| 5. Actual Trained ML Models | 0.0% | 0 trained models, 0 `.pkl`/`.joblib`/`.onnx`/`.pt` artifacts; only naive/3-day MA baselines |
| 6. RL Readiness | 5.0% | `rl_policy.py` has state/reward schemas + `compute_farmer_reward()` only; no simulator, no transitions, no policy |
| 7. Python Optimization | 45.0% | `/optimize-vrp` OR-Tools VRP works in code; `/optimize` ignores `time_windows_min`; `Dockerfile` omits `ml/`; no auth; untested `/optimize-vrp` |
| 8. Node Backend | 50.0% | 17 routers mounted; `OptimizerClientService` wired; `UNAVAILABLE`/`UNOPTIMIZED` returned as HTTP 200; `OPTIMISED` typo in `pools.routes.ts`; `env` var mismatch |
| 9. Database & Persistence | 20.0% | 25 migrations exist, but clean replay fails (`017`/`019` duplicates, `017`->`018` forward refs, `016`/`018` collisions); `config.toml` missing; `019` `FOUND` fix is good |
| 10. Farmer-to-Payout Workflow | 20.0% | Only stages 1–8 partially work; stages 9–25 are disconnected from frontend or broken by schema mismatches |
| 11. Frontend Functionality | 30.0% | 27+ routes, auth & SmartMandi live prices work; 7+ pages call non-existent `/api/*` routes; no transporter/pool/sales/payout UI |
| 12. Mobile UX | 25.0% | Mobile views exist for several pages, but `MobileSmartMandiView` omits `NetProfitComparisonPanel` |
| 13. Desktop UX | 35.0% | Desktop `SmartMandiPage` renders `NetProfitComparisonPanel` (with partial inputs); many pages are static mockups |
| 14. Security | 25.0% | `authenticateToken` on routes, `021`/`022` harden verification triggers; Python optimizer has 0 auth; `logistics.routes.ts` has 0 ownership checks; `016` tables have 0 RLS policies |
| 15. Testing | 30.0% | `client` Vitest 26/26 pass; `server` Vitest 61/63 pass (2 failed); `pytest` not installed locally; `supabase test db` blocked by missing `config.toml` & broken migrations |
| 16. Deployment Readiness | 15.0% | `npm run build` passes; `optimizer/Dockerfile` broken (`COPY ml/` missing); DB migrations cannot replay cleanly |

---

## 4. Audit Deliverables Index

1. [REQUIREMENTS_TRACEABILITY_MATRIX.md](file:///d:/Development/Projects/TEAM%20PROJECTS/BF/BharatFarm/docs/project-audit/REQUIREMENTS_TRACEABILITY_MATRIX.md)
2. [MATHEMATICAL_CORRECTNESS_AUDIT.md](file:///d:/Development/Projects/TEAM%20PROJECTS/BF/BharatFarm/docs/project-audit/MATHEMATICAL_CORRECTNESS_AUDIT.md)
3. [ML_MODEL_INVENTORY_AND_READINESS.md](file:///d:/Development/Projects/TEAM%20PROJECTS/BF/BharatFarm/docs/project-audit/ML_MODEL_INVENTORY_AND_READINESS.md)
4. [RL_READINESS_AUDIT.md](file:///d:/Development/Projects/TEAM%20PROJECTS/BF/BharatFarm/docs/project-audit/RL_READINESS_AUDIT.md)
5. [PYTHON_OPTIMIZER_AUDIT.md](file:///d:/Development/Projects/TEAM%20PROJECTS/BF/BharatFarm/docs/project-audit/PYTHON_OPTIMIZER_AUDIT.md)
6. [NODE_BACKEND_INTEGRATION_AUDIT.md](file:///d:/Development/Projects/TEAM%20PROJECTS/BF/BharatFarm/docs/project-audit/NODE_BACKEND_INTEGRATION_AUDIT.md)
7. [DATABASE_RLS_AND_PERSISTENCE_AUDIT.md](file:///d:/Development/Projects/TEAM%20PROJECTS/BF/BharatFarm/docs/project-audit/DATABASE_RLS_AND_PERSISTENCE_AUDIT.md)
8. [FARMER_TO_PAYOUT_WORKFLOW_AUDIT.md](file:///d:/Development/Projects/TEAM%20PROJECTS/BF/BharatFarm/docs/project-audit/FARMER_TO_PAYOUT_WORKFLOW_AUDIT.md)
9. [FRONTEND_AND_RESPONSIVE_AUDIT.md](file:///d:/Development/Projects/TEAM%20PROJECTS/BF/BharatFarm/docs/project-audit/FRONTEND_AND_RESPONSIVE_AUDIT.md)
10. [SECURITY_AND_PRODUCTION_READINESS.md](file:///d:/Development/Projects/TEAM%20PROJECTS/BF/BharatFarm/docs/project-audit/SECURITY_AND_PRODUCTION_READINESS.md)
11. [TEST_AND_CI_AUDIT.md](file:///d:/Development/Projects/TEAM%20PROJECTS/BF/BharatFarm/docs/project-audit/TEST_AND_CI_AUDIT.md)
12. [PRIORITIZED_GAP_ANALYSIS.md](file:///d:/Development/Projects/TEAM%20PROJECTS/BF/BharatFarm/docs/project-audit/PRIORITIZED_GAP_ANALYSIS.md)
