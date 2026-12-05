# BharatFarm — Checkpoint 02 Handoff

**Checkpoint Archive:** `BharatFarm-HCMRI_checkpoint02.zip`  
**Git Branch / Commit:** `main` @ `61a5582`  
**Date:** 2026-12-05  

## 1. Completed Work
- **Weather Ingestion (`optimizer/data_pipeline/weather_ingestion.py`)**: Configured for Open-Meteo `models=era5` and `timezone=Asia/Kolkata`. Downloaded 366 days of 2024 ERA5 reanalysis for Purba Medinipur (`22.42, 87.92`):
  - Raw JSON: `data/raw/weather/weather_era5_22.420_87.920_2024-01-01_2024-12-31.json` (SHA-256 prefix: `2eff82862154`)
  - Normalized CSV: `data/processed/weather/weather_era5_22.420_87.920_2024-01-01_2024-12-31.csv`
  - Manifest: `data/manifests/weather_open_meteo_manifest.json`
- **Mandi Ingestion (`optimizer/data_pipeline/mandi_ingestion.py`, `run_mandi_ingestion.py`)**: Standardized on `DATA_GOV_IN_API_KEY`, added pagination, exponential backoff, resumable `checkpoint.json`, and canonical schema normalization.
- **Crop APY Ingestion (`optimizer/data_pipeline/crop_ingestion.py`)**: Added `import_apy_file()` for official DES APY CSV/XLSX exports.
- **Normalization & Forecasting**: Added `optimizer/data_pipeline/normalization.py` (explicit crop taxonomy) and updated `optimizer/ml/price_forecasting.py` (chronological sort/dedup).
- **Crop-Market Risk**: Fixed `optimizer/crop_market_risk/geographic_matching.py` (`farm_crop_id`/`farm_id` dedup + privacy threshold) and added `/crop-market-risk/compare` alias in `router.py`.
- **Database & Backend**: Added `supabase/migrations/036_reconcile_farmer_farms_canonical.sql` and removed `MOCK_INTENTION_DB` from production path in `server/src/controllers/cropRisk.controller.ts`.
- **Frontend**: Added `saveFieldRegistrationAsync` and `getFieldRegistrationAsync` in `client/src/modules/sih/price-risk/priceRisk.service.ts`.
- **Docker**: Updated `optimizer/Dockerfile` to copy `artifacts/`.

## 2. Verified Test & Build Results
- `optimizer\.venv\Scripts\python.exe -m pytest optimizer -q`: **17 passed**
- `npm run build` (`@bharatfarm/shared`, `@bharatfarm/client`, `@bharatfarm/server`): **Passed**

## 3. Honest Blockers & Pending Work
- **Mandi Dataset**: `BLOCKED_BY_ACCESS` (`DATA_GOV_IN_API_KEY` not set; `api.data.gov.in` timed out).
- **Crop APY Dataset**: `BLOCKED_BY_ACCESS` (`data.desagri.gov.in` timed out).
- **Pending**: Wire `FarmerRegistrationPage.tsx` and `BeforeYouSowPage.tsx` UI components to `saveFieldRegistrationAsync` / `getFieldRegistrationAsync`, build & health-check the Docker image, and run full E2E integration tests once live mandi/APY data is available.
