-- Migration 031: Reconcile Join Pool Path, Mandis Reference & Realtime Publication
-- Forward-only migration; does not modify applied migrations 001-030.

-- 1. Single public join path: join_pool_hold + pool_bookings.
--    Revoke client execution on legacy reserve_pool_capacity_atomic.
REVOKE ALL ON FUNCTION public.reserve_pool_capacity_atomic(UUID, NUMERIC, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_pool_capacity_atomic(UUID, NUMERIC, TEXT) TO service_role;

-- 2. Link mandis (028) to canonical mandi_locations (014)
ALTER TABLE public.mandis
  ADD COLUMN IF NOT EXISTS mandi_location_id UUID REFERENCES public.mandis(id) ON DELETE SET NULL;

-- 3. Add pool_bookings and notifications to supabase_realtime publication
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.pool_bookings;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
