-- Structured route review metadata stays on the existing pool record. It never
-- creates or mutates membership, booking, payment, or notification rows.
ALTER TABLE public.transport_pools
  ADD COLUMN IF NOT EXISTS route_summary JSONB;

COMMENT ON COLUMN public.transport_pools.route_summary IS
  'Verified ORS route review metadata, including scenario marker, ordered stops, distances, detour and capacity summary.';
