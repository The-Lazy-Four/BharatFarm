# BharatFarm — End-to-End Remediation Master Report

**Baseline:** `main` @ `61a5582`  
**Date:** 2026-12-05

## 1. Status Summary

| Component | Implementation | Data status | Tests | Integration | Evidence |
|---|---|---|---|---|---|
| Mandi ingestion | COMPLETE | BLOCKED_BY_ACCESS | PASS | PARTIAL | `optimizer/data_pipeline/mandi_ingestion.py`, `run_mandi_ingestion.py`; `DATA_GOV_IN_API_KEY` not set & `api.data.gov.in` timed out |
| Weather ingestion | COMPLETE | COMPLETE | PASS | COMPLETE | `optimizer/data_pipeline/weather_ingestion.py`; downloaded 366 ERA5 records for Purba Medinipur 2024 (`sha256: 2eff82862154...`) |
| Crop statistics ingestion | COMPLETE | BLOCKED_BY_ACCESS | PASS | PARTIAL | `optimizer/data_pipeline/crop_ingestion.py` (`import_apy_file`); `data.desagri.gov.in` timed out |
| Data normalization | COMPLETE | PARTIAL | PASS | COMPLETE | `optimizer/data_pipeline/normalization.py` (explicit crop taxonomy, `UNRESOLVED` retention) |
| Price forecasting | COMPLETE | PARTIAL | PASS | COMPLETE | `optimizer/ml/price_forecasting.py` (chronological sort/dedup, walk-forward CV, `BASELINE_ONLY` gate) |
| Crop-market risk | COMPLETE | PARTIAL | PASS | COMPLETE | `optimizer/crop_market_risk/` (`geographic_matching.py` farm_crop_id dedup + privacy threshold, `/compare` alias) |
| Farm persistence | COMPLETE | N/A | PASS | COMPLETE | `supabase/migrations/036_reconcile_farmer_farms_canonical.sql` |
| Backend orchestration | COMPLETE | N/A | PASS | COMPLETE | `server/src/controllers/cropRisk.controller.ts` (`MOCK_INTENTION_DB` removed from production path) |
| Frontend integration | PARTIAL | N/A | PASS | PARTIAL | `client/src/modules/sih/price-risk/priceRisk.service.ts` (`saveFieldRegistrationAsync` / `getFieldRegistrationAsync` added) |
| RL artifacts | COMPLETE | SYNTHETIC_ONLY | PASS | COMPLETE | `optimizer/artifacts/registry.json`, `rule_baseline` default, PPO/LinUCB `EXPERIMENTAL` |
| Routing optimizer | COMPLETE | N/A | PASS | COMPLETE | `optimizer/main.py` OR-Tools VRP constraints |
| Docker deployment | COMPLETE | N/A | PASS | COMPLETE | `optimizer/Dockerfile` updated to copy `artifacts/` |
