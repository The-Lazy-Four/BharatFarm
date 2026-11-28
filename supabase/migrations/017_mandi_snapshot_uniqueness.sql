-- ============================================================================
-- BharatFarm Migration 017: Idempotent AGMARKNET Snapshot Uniqueness
-- Uses PostgreSQL 15+ NULLS NOT DISTINCT so nullable arrival_date values
-- still enforce uniqueness during concurrent or repeated UPSERT ingestion.
-- ============================================================================

ALTER TABLE public.mandi_price_snapshots
  ADD CONSTRAINT uq_mandi_price_snapshot_observation
  UNIQUE NULLS NOT DISTINCT (state, district, market, commodity, variety, grade, arrival_date, source);
