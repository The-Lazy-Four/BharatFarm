-- Persist ORS road route data on transport_pools so created pools can
-- reliably render View Route across refreshes without recalculating on every load.

ALTER TABLE public.transport_pools
  ADD COLUMN IF NOT EXISTS route_geometry JSONB,
  ADD COLUMN IF NOT EXISTS route_stops JSONB,
  ADD COLUMN IF NOT EXISTS route_distance_meters INTEGER,
  ADD COLUMN IF NOT EXISTS route_duration_seconds INTEGER,
  ADD COLUMN IF NOT EXISTS route_provider TEXT,
  ADD COLUMN IF NOT EXISTS route_profile TEXT,
  ADD COLUMN IF NOT EXISTS route_status TEXT NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS route_error TEXT,
  ADD COLUMN IF NOT EXISTS route_input_hash TEXT,
  ADD COLUMN IF NOT EXISTS route_version INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS route_generated_at TIMESTAMPTZ;

COMMENT ON COLUMN public.transport_pools.route_geometry IS 'Persisted GeoJSON LineString geometry from routing provider (ORS).';
COMMENT ON COLUMN public.transport_pools.route_stops IS 'Ordered pickup stops and destination coordinates used to generate the route.';
COMMENT ON COLUMN public.transport_pools.route_input_hash IS 'SHA-256 hash of ordered stop coordinates + profile to detect stale routes.';
