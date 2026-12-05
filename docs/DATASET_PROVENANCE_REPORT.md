# Dataset Provenance Report

**Date:** 2026-12-05

- **Mandi Prices (`optimizer/data_pipeline/mandi_ingestion.py`, `data/schemas/mandi_price.schema.json`):** Integrates with `api.data.gov.in` (AGMARKNET). Requires `DATA_GOV_API_KEY`; returns `BLOCKED_BY_ACCESS` manifest if unconfigured. No synthetic fallback.
- **Historical Weather (`optimizer/data_pipeline/weather_ingestion.py`):** Integrates with Open-Meteo Archive API (ERA5/IFS Reanalysis, CC BY 4.0). Explicitly labelled as gridded reanalysis, not direct field-station observations.
- **Crop Cultivation (`optimizer/data_pipeline/crop_ingestion.py`):** Integrates with DESAGRI / WBDCS AgriStack. Credential-gated portals return `BLOCKED_BY_ACCESS` manifest when tokens are absent.
- **Farm Registrations (`supabase/migrations/028_canonical_farms_and_decision_logs.sql`):** Canonical `farms`, `farm_crops`, and `farm_harvests` tables with RLS and audit timestamps.
