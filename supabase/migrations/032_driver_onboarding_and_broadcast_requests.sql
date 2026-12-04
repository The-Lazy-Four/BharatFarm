-- Migration 032: Public Pool Summary View, Driver Onboarding, Online Heartbeat & First-Accept-Wins Requests
-- Forward-only migration; does not modify applied migrations 001-031.

-- 1. Public-safe summary view (no creator_user_id, selected_driver_id, or exact coordinates)
CREATE OR REPLACE VIEW public.pool_public_summary AS
SELECT
  pool_id,
  bulk_id,
  mandi_id,
  commodity,
  status,
  total_required_capacity,
  available_capacity,
  transport_date,
  road_distance_km,
  road_duration_min,
  estimated_cost_inr,
  created_at
FROM public.transport_pools;

GRANT SELECT ON public.pool_public_summary TO authenticated, anon;

-- 2. Driver Profiles (onboarding, online status, heartbeat, is_test flag)
CREATE TABLE IF NOT EXISTS public.driver_profiles (
  driver_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  vehicle_type TEXT NOT NULL,
  registration_number TEXT NOT NULL,
  max_capacity_kg NUMERIC(12, 2) NOT NULL CHECK (max_capacity_kg > 0),
  service_radius_km NUMERIC(8, 2) NOT NULL DEFAULT 50 CHECK (service_radius_km > 0),
  verification_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('pending', 'approved', 'rejected', 'suspended')),
  is_online BOOLEAN NOT NULL DEFAULT false,
  last_seen_at TIMESTAMPTZ,
  current_lat DOUBLE PRECISION,
  current_lng DOUBLE PRECISION,
  rating NUMERIC(3, 2) NOT NULL DEFAULT 4.8,
  is_test BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.driver_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "driver_profiles_owner_all" ON public.driver_profiles;
CREATE POLICY "driver_profiles_owner_all"
  ON public.driver_profiles
  FOR ALL
  TO authenticated
  USING (auth.uid() = driver_id)
  WITH CHECK (auth.uid() = driver_id);

-- 3. Driver Pool Requests (broadcast to eligible nearby drivers, 2h expiry)
CREATE TABLE IF NOT EXISTS public.driver_pool_requests (
  request_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_id UUID NOT NULL REFERENCES public.transport_pools(pool_id) ON DELETE CASCADE,
  driver_id UUID NOT NULL REFERENCES public.driver_profiles(driver_id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'rejected', 'taken', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '2 hours'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (pool_id, driver_id)
);

ALTER TABLE public.driver_pool_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "driver_requests_owner_select" ON public.driver_pool_requests;
CREATE POLICY "driver_requests_owner_select"
  ON public.driver_pool_requests
  FOR SELECT
  TO authenticated
  USING (auth.uid() = driver_id);

-- 4. First-Accept-Wins RPC: respond_driver_request(request_id, accept)
CREATE OR REPLACE FUNCTION public.respond_driver_request(
  p_request_id UUID,
  p_accept BOOLEAN
)
RETURNS public.driver_pool_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_req public.driver_pool_requests;
  v_pool public.transport_pools;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_req
  FROM public.driver_pool_requests
  WHERE request_id = p_request_id AND driver_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Driver request not found or not addressed to you' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_req.status <> 'pending' OR v_req.expires_at <= now() THEN
    RAISE EXCEPTION 'Request is already %', v_req.status USING ERRCODE = 'check_violation';
  END IF;

  IF NOT p_accept THEN
    UPDATE public.driver_pool_requests
    SET status = 'rejected', updated_at = now()
    WHERE request_id = p_request_id
    RETURNING * INTO v_req;
    RETURN v_req;
  END IF;

  -- Lock the pool row: first accept wins
  SELECT * INTO v_pool
  FROM public.transport_pools
  WHERE pool_id = v_req.pool_id
  FOR UPDATE;

  IF lower(COALESCE(v_pool.status, '')) <> 'awaiting_driver' THEN
    UPDATE public.driver_pool_requests
    SET status = 'taken', updated_at = now()
    WHERE request_id = p_request_id;
    RAISE EXCEPTION 'Pool already taken by another driver' USING ERRCODE = 'check_violation';
  END IF;

  -- Transition pool: awaiting_driver -> confirmed -> open_for_joining
  UPDATE public.transport_pools
  SET status = 'confirmed', selected_driver_id = v_user_id, updated_at = now()
  WHERE pool_id = v_req.pool_id;

  UPDATE public.transport_pools
  SET status = 'open_for_joining', updated_at = now()
  WHERE pool_id = v_req.pool_id;

  UPDATE public.driver_pool_requests
  SET status = 'accepted', updated_at = now()
  WHERE request_id = p_request_id
  RETURNING * INTO v_req;

  UPDATE public.driver_pool_requests
  SET status = 'taken', updated_at = now()
  WHERE pool_id = v_req.pool_id AND request_id <> p_request_id AND status = 'pending';

  INSERT INTO public.notifications (user_id, type, payload, dedupe_key)
  VALUES (
    v_pool.creator_user_id,
    'DRIVER_ACCEPTED',
    jsonb_build_object('pool_id', v_pool.pool_id, 'bulk_id', v_pool.bulk_id, 'driver_id', v_user_id),
    'driver_accepted:' || v_pool.pool_id::text
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN v_req;
END;
$$;

REVOKE ALL ON FUNCTION public.respond_driver_request(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_driver_request(UUID, BOOLEAN) TO authenticated, service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.driver_pool_requests;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
