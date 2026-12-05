-- Reconcile the legacy 027 driver_profiles schema with the 032 onboarding API,
-- then add service-role RPC bridges for the application's verified JWT users.

ALTER TABLE public.driver_profiles
  ADD COLUMN IF NOT EXISTS driver_id UUID,
  ADD COLUMN IF NOT EXISTS id UUID DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS user_id UUID,
  ADD COLUMN IF NOT EXISTS full_name TEXT,
  ADD COLUMN IF NOT EXISTS name TEXT,
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS vehicle_type TEXT,
  ADD COLUMN IF NOT EXISTS registration_number TEXT,
  ADD COLUMN IF NOT EXISTS max_capacity_kg NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS service_radius_km NUMERIC(8, 2) NOT NULL DEFAULT 50,
  ADD COLUMN IF NOT EXISTS is_online BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS current_lat DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS current_lng DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS is_test BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT false;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='driver_profiles' AND column_name='transporter_id') THEN
    ALTER TABLE public.driver_profiles ALTER COLUMN transporter_id DROP NOT NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='driver_profiles' AND column_name='full_name') THEN
    ALTER TABLE public.driver_profiles ALTER COLUMN full_name DROP NOT NULL;
  END IF;
  UPDATE public.driver_profiles
  SET driver_id = COALESCE(driver_id, user_id)
  WHERE driver_id IS NULL AND user_id IS NOT NULL;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_driver_profiles_driver_id_unique
  ON public.driver_profiles(driver_id);
CREATE INDEX IF NOT EXISTS idx_driver_profiles_discovery
  ON public.driver_profiles(is_online, max_capacity_kg, verification_status)
  WHERE driver_id IS NOT NULL;

-- Migration 031 pointed this link back at mandis itself by mistake. Repoint it
-- to the verified coordinate table before the pool RPC uses the relationship.
ALTER TABLE public.mandis DROP CONSTRAINT IF EXISTS mandis_mandi_location_id_fkey;
UPDATE public.mandis m
SET mandi_location_id = ml.mandi_id
FROM public.mandi_locations ml
WHERE lower(trim(m.name)) = lower(trim(ml.market_name))
  AND lower(trim(m.district)) = lower(trim(ml.district))
  AND lower(trim(m.state)) = lower(trim(ml.state))
  AND ml.verification_status = 'VERIFIED'
  AND (m.mandi_location_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.mandi_locations x WHERE x.mandi_id = m.mandi_location_id));
UPDATE public.mandis m
SET mandi_location_id = NULL
WHERE m.mandi_location_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.mandi_locations ml WHERE ml.mandi_id = m.mandi_location_id);
ALTER TABLE public.mandis
  ADD CONSTRAINT mandis_mandi_location_id_fkey
  FOREIGN KEY (mandi_location_id) REFERENCES public.mandi_locations(mandi_id) ON DELETE SET NULL;

DO $$
DECLARE constraint_name TEXT;
BEGIN
  FOR constraint_name IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.driver_profiles'::regclass
      AND pg_get_constraintdef(oid) ILIKE '%verification_status%'
  LOOP
    EXECUTE format('ALTER TABLE public.driver_profiles DROP CONSTRAINT %I', constraint_name);
  END LOOP;
END $$;

ALTER TABLE public.driver_profiles
  ADD CONSTRAINT driver_profiles_verification_status_compat_check
  CHECK (verification_status IN ('PENDING', 'VERIFIED', 'REJECTED', 'SUSPENDED', 'pending', 'approved', 'rejected', 'suspended'));

CREATE TABLE IF NOT EXISTS public.driver_pool_requests (
  request_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_id UUID NOT NULL REFERENCES public.transport_pools(pool_id) ON DELETE CASCADE,
  driver_id UUID NOT NULL REFERENCES public.driver_profiles(driver_id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'taken', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '2 hours'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (pool_id, driver_id)
);

ALTER TABLE public.driver_pool_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "driver_requests_owner_select" ON public.driver_pool_requests;
CREATE POLICY "driver_requests_owner_select"
  ON public.driver_pool_requests FOR SELECT TO authenticated
  USING (
    auth.uid() = driver_id
    OR EXISTS (
      SELECT 1 FROM public.transport_pools p
      WHERE p.pool_id = driver_pool_requests.pool_id AND p.creator_user_id = auth.uid()
    )
  );
GRANT SELECT ON public.driver_pool_requests TO authenticated;
GRANT ALL ON public.driver_pool_requests TO service_role;

DROP POLICY IF EXISTS "Drivers read own or verified drivers" ON public.driver_profiles;
DROP POLICY IF EXISTS "driver_profiles_owner_select" ON public.driver_profiles;
CREATE POLICY "driver_profiles_owner_select"
  ON public.driver_profiles FOR SELECT TO authenticated
  USING (auth.uid() = driver_id OR auth.uid() = user_id);
GRANT SELECT ON public.driver_profiles TO authenticated;

CREATE OR REPLACE VIEW public.pool_public_summary AS
SELECT p.pool_id, p.bulk_id, p.mandi_id, p.commodity, p.status,
       p.total_required_capacity, p.available_capacity, p.transport_date,
       p.road_distance_km, p.road_duration_min, p.estimated_cost_inr, p.created_at,
       m.name AS target_mandi, m.district AS target_district, m.state AS target_state
FROM public.transport_pools p
LEFT JOIN public.mandis m ON m.id = p.mandi_id;
GRANT SELECT ON public.pool_public_summary TO authenticated, anon;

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
  v_request public.driver_pool_requests;
  v_pool public.transport_pools;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO v_request FROM public.driver_pool_requests
  WHERE request_id = p_request_id AND driver_id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Driver request not found or not addressed to you' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_request.status <> 'pending' THEN
    RAISE EXCEPTION 'Request is already %', v_request.status USING ERRCODE = 'check_violation';
  END IF;
  IF v_request.expires_at <= now() THEN
    UPDATE public.driver_pool_requests SET status = 'expired', updated_at = now()
    WHERE request_id = p_request_id RETURNING * INTO v_request;
    RETURN v_request;
  END IF;
  IF NOT p_accept THEN
    UPDATE public.driver_pool_requests SET status = 'rejected', updated_at = now()
    WHERE request_id = p_request_id RETURNING * INTO v_request;
    RETURN v_request;
  END IF;

  SELECT * INTO v_pool FROM public.transport_pools
  WHERE pool_id = v_request.pool_id FOR UPDATE;
  IF lower(COALESCE(v_pool.status, '')) <> 'awaiting_driver' THEN
    UPDATE public.driver_pool_requests SET status = 'taken', updated_at = now()
    WHERE request_id = p_request_id RETURNING * INTO v_request;
    RETURN v_request;
  END IF;

  UPDATE public.transport_pools
  SET status = 'confirmed', selected_driver_id = v_user_id, updated_at = now()
  WHERE pool_id = v_request.pool_id;
  UPDATE public.transport_pools SET status = 'open_for_joining', updated_at = now()
  WHERE pool_id = v_request.pool_id;
  UPDATE public.driver_pool_requests SET status = 'accepted', updated_at = now()
  WHERE request_id = p_request_id RETURNING * INTO v_request;
  UPDATE public.driver_pool_requests SET status = 'taken', updated_at = now()
  WHERE pool_id = v_request.pool_id AND request_id <> p_request_id AND status = 'pending';
  INSERT INTO public.notifications (user_id, type, payload, dedupe_key)
  VALUES (v_pool.creator_user_id, 'DRIVER_ACCEPTED',
    jsonb_build_object('pool_id', v_pool.pool_id, 'bulk_id', v_pool.bulk_id, 'driver_id', v_user_id),
    'driver_accepted:' || v_pool.pool_id::text)
  ON CONFLICT (dedupe_key) DO NOTHING;
  RETURN v_request;
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_driver_request_for_user(
  p_request_id UUID,
  p_accept BOOLEAN,
  p_driver_id UUID,
  p_production BOOLEAN DEFAULT false
)
RETURNS public.driver_pool_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile public.driver_profiles;
  v_request public.driver_pool_requests;
BEGIN
  IF p_driver_id IS NULL THEN
    RAISE EXCEPTION 'Authenticated driver is required' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM set_config('request.jwt.claim.sub', p_driver_id::text, true);

  SELECT * INTO v_profile FROM public.driver_profiles WHERE driver_id = p_driver_id FOR UPDATE;
  IF NOT FOUND OR lower(COALESCE(v_profile.verification_status, '')) NOT IN ('approved', 'verified') THEN
    RAISE EXCEPTION 'Verified driver profile required' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_production AND (COALESCE(v_profile.is_test, false) OR COALESCE(v_profile.is_demo, false)) THEN
    RAISE EXCEPTION 'Demo drivers cannot respond in production' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_request FROM public.driver_pool_requests
  WHERE request_id = p_request_id AND driver_id = p_driver_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Driver request not found or not addressed to you' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_request.status <> 'pending' THEN
    RAISE EXCEPTION 'Request is already %', v_request.status USING ERRCODE = 'check_violation';
  END IF;
  IF v_request.expires_at <= now() THEN
    UPDATE public.driver_pool_requests SET status = 'expired', updated_at = now()
    WHERE request_id = p_request_id RETURNING * INTO v_request;
    RETURN v_request;
  END IF;

  RETURN public.respond_driver_request(p_request_id, p_accept);
END;
$$;

REVOKE ALL ON FUNCTION public.respond_driver_request_for_user(UUID, BOOLEAN, UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.respond_driver_request_for_user(UUID, BOOLEAN, UUID, BOOLEAN) TO service_role;
REVOKE ALL ON FUNCTION public.respond_driver_request(UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.respond_driver_request(UUID, BOOLEAN) TO service_role;

-- The application authenticates its own signed JWTs and uses a service client
-- for database work, so this RPC receives the user ID only from that server.
-- It also keeps the distinct mandis.id and mandi_locations.mandi_id FKs aligned.
CREATE OR REPLACE FUNCTION public.create_transport_pool_for_user(
  p_user_id UUID,
  p_idempotency_key TEXT,
  p_mandi_id UUID,
  p_pickup_label TEXT,
  p_pickup_lat DOUBLE PRECISION,
  p_pickup_lng DOUBLE PRECISION,
  p_transport_date DATE,
  p_vehicle_capacity_kg NUMERIC,
  p_allocations JSONB
)
RETURNS public.transport_pools
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_mandi public.mandis;
  v_location public.mandi_locations;
  v_existing public.transport_pools;
  v_pool public.transport_pools;
  v_item JSONB;
  v_listing public.crop_listings;
  v_total_kg NUMERIC := 0;
  v_crop TEXT;
  v_qty NUMERIC;
BEGIN
  IF p_user_id IS NULL THEN RAISE EXCEPTION 'Authenticated farmer required' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF p_vehicle_capacity_kg IS NULL OR p_vehicle_capacity_kg <= 0 THEN RAISE EXCEPTION 'Vehicle capacity must be positive' USING ERRCODE = 'check_violation'; END IF;
  IF p_transport_date IS NULL OR p_transport_date < CURRENT_DATE THEN RAISE EXCEPTION 'Transport date must be today or later' USING ERRCODE = 'check_violation'; END IF;
  IF jsonb_typeof(p_allocations) <> 'array' OR jsonb_array_length(p_allocations) = 0 THEN RAISE EXCEPTION 'At least one crop listing allocation is required' USING ERRCODE = 'check_violation'; END IF;

  PERFORM set_config('request.jwt.claim.sub', p_user_id::text, true);
  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.transport_pools
    WHERE creator_user_id = p_user_id AND idempotency_key = p_idempotency_key LIMIT 1;
    IF FOUND THEN RETURN v_existing; END IF;
  END IF;

  SELECT * INTO v_mandi FROM public.mandis WHERE id = p_mandi_id FOR SHARE;
  IF NOT FOUND OR v_mandi.mandi_location_id IS NULL THEN
    RAISE EXCEPTION 'Selected mandi has no linked verified map location' USING ERRCODE = 'check_violation';
  END IF;
  SELECT * INTO v_location FROM public.mandi_locations WHERE mandi_id = v_mandi.mandi_location_id AND verification_status = 'VERIFIED';
  IF NOT FOUND THEN RAISE EXCEPTION 'Selected mandi coordinates are not verified' USING ERRCODE = 'check_violation'; END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_allocations)
  LOOP
    v_qty := (v_item->>'quantity_kg')::NUMERIC;
    IF v_qty IS NULL OR v_qty <= 0 THEN RAISE EXCEPTION 'Allocation quantity must be positive' USING ERRCODE = 'check_violation'; END IF;
    SELECT * INTO v_listing FROM public.crop_listings
    WHERE listing_id = (v_item->>'listing_id')::UUID AND farmer_user_id = p_user_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Crop listing not found or not owned by farmer' USING ERRCODE = 'insufficient_privilege'; END IF;
    IF COALESCE(v_listing.remaining_quantity_kg, v_listing.quantity_kg, 0) < v_qty THEN
      RAISE EXCEPTION 'Allocation exceeds remaining crop listing quantity' USING ERRCODE = 'check_violation';
    END IF;
    IF v_crop IS NULL THEN v_crop := v_listing.crop_name; END IF;
    IF lower(v_crop) <> lower(v_listing.crop_name) THEN RAISE EXCEPTION 'Pool listings must have one crop type' USING ERRCODE = 'check_violation'; END IF;
    v_total_kg := v_total_kg + v_qty;
  END LOOP;
  IF p_vehicle_capacity_kg < v_total_kg THEN RAISE EXCEPTION 'Vehicle capacity must cover the full load (% kg)', v_total_kg USING ERRCODE = 'check_violation'; END IF;

  INSERT INTO public.transport_pools (
    creator_user_id, bulk_id, mandi_id, origin_location, destination_mandi_id,
    commodity, total_required_capacity, available_capacity, departure_window,
    status, transport_date, estimated_cost_inr, selected_driver_id, idempotency_key
  ) VALUES (
    p_user_id, public.generate_bf_bulk_id(), v_mandi.id,
    jsonb_build_object('pickup_label', COALESCE(p_pickup_label, ''), 'latitude', p_pickup_lat, 'longitude', p_pickup_lng,
      'mandi', v_location.market_name, 'destination_latitude', v_location.latitude, 'destination_longitude', v_location.longitude),
    v_location.mandi_id, COALESCE(v_crop, 'Crop'), p_vehicle_capacity_kg, p_vehicle_capacity_kg - v_total_kg,
    tstzrange(GREATEST(now(), p_transport_date::timestamptz), (p_transport_date + 1)::timestamptz, '[)'),
    'awaiting_driver', p_transport_date, NULL, NULL, p_idempotency_key
  ) RETURNING * INTO v_pool;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_allocations)
  LOOP
    v_qty := (v_item->>'quantity_kg')::NUMERIC;
    UPDATE public.crop_listings SET remaining_quantity_kg = COALESCE(remaining_quantity_kg, quantity_kg) - v_qty, updated_at = now()
    WHERE listing_id = (v_item->>'listing_id')::UUID AND farmer_user_id = p_user_id;
    INSERT INTO public.listing_allocations (listing_id, pool_id, farmer_user_id, allocated_quantity_kg, status)
    VALUES ((v_item->>'listing_id')::UUID, v_pool.pool_id, p_user_id, v_qty, 'ALLOCATED')
    ON CONFLICT (listing_id, pool_id) DO NOTHING;
  END LOOP;
  RETURN v_pool;
END;
$$;

REVOKE ALL ON FUNCTION public.create_transport_pool_for_user(UUID, TEXT, UUID, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, DATE, NUMERIC, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_transport_pool_for_user(UUID, TEXT, UUID, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, DATE, NUMERIC, JSONB) TO service_role;
