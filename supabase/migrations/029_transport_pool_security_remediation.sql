-- Migration 029: Security & Correctness Remediation for Migration 028
-- Forward-only migration; does not modify applied migrations 001-028.

-- 1. Canonical Mandis Protection: read-only for anon/authenticated
REVOKE INSERT, UPDATE, DELETE ON public.mandis FROM anon, authenticated;
GRANT SELECT ON public.mandis TO anon, authenticated;

-- 2. Persistent Pool Capacity Reservations Audit Table
CREATE TABLE IF NOT EXISTS public.pool_capacity_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_id UUID NOT NULL REFERENCES public.transport_pools(pool_id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  quantity_kg NUMERIC(12, 2) NOT NULL CHECK (quantity_kg > 0),
  idempotency_key TEXT,
  payment_status TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION'
    CHECK (payment_status IN ('PENDING_VERIFICATION', 'VERIFIED_PAID', 'RELEASED', 'EXPIRED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_pool_reservations_idempotency
  ON public.pool_capacity_reservations(pool_id, user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

ALTER TABLE public.pool_capacity_reservations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pool_reservations_owner_select" ON public.pool_capacity_reservations;
CREATE POLICY "pool_reservations_owner_select"
  ON public.pool_capacity_reservations
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

REVOKE INSERT, UPDATE, DELETE ON public.pool_capacity_reservations FROM anon, authenticated;
GRANT SELECT ON public.pool_capacity_reservations TO authenticated;

-- 3. Remediate create_transport_pool_atomic:
--    - Aggregates duplicate listing_ids before validation
--    - Persists listing_allocations
--    - Handles concurrent unique_violation on idempotency_key
--    - Validates destination, capacity, date, cost, distance, duration
CREATE OR REPLACE FUNCTION public.create_transport_pool_atomic(
  p_idempotency_key TEXT,
  p_mandi_id UUID,
  p_destination_mandi TEXT,
  p_destination_lat DOUBLE PRECISION,
  p_destination_lon DOUBLE PRECISION,
  p_transport_date DATE,
  p_vehicle_capacity_kg NUMERIC,
  p_estimated_cost_inr NUMERIC,
  p_road_distance_km NUMERIC,
  p_road_duration_min NUMERIC,
  p_notes TEXT,
  p_driver_id UUID,
  p_allocations JSONB
)
RETURNS public.transport_pools
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_existing public.transport_pools;
  v_pool public.transport_pools;
  v_bulk_id TEXT;
  v_total_kg NUMERIC := 0;
  v_crop_name TEXT;
  v_agg RECORD;
  v_listing RECORD;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_destination_mandi IS NULL OR char_length(trim(p_destination_mandi)) < 2 THEN
    RAISE EXCEPTION 'Valid destination mandi is required' USING ERRCODE = 'check_violation';
  END IF;

  IF p_transport_date IS NULL OR p_transport_date < CURRENT_DATE THEN
    RAISE EXCEPTION 'Transport date cannot be in the past' USING ERRCODE = 'check_violation';
  END IF;

  IF p_vehicle_capacity_kg IS NULL OR p_vehicle_capacity_kg <= 0 THEN
    RAISE EXCEPTION 'Vehicle capacity must be > 0' USING ERRCODE = 'check_violation';
  END IF;

  IF p_estimated_cost_inr IS NOT NULL AND p_estimated_cost_inr < 0 THEN
    RAISE EXCEPTION 'Estimated cost cannot be negative' USING ERRCODE = 'check_violation';
  END IF;

  IF p_road_distance_km IS NOT NULL AND p_road_distance_km < 0 THEN
    RAISE EXCEPTION 'Road distance cannot be negative' USING ERRCODE = 'check_violation';
  END IF;

  IF p_road_duration_min IS NOT NULL AND p_road_duration_min < 0 THEN
    RAISE EXCEPTION 'Road duration cannot be negative' USING ERRCODE = 'check_violation';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.transport_pools
    WHERE creator_user_id = v_user_id AND idempotency_key = p_idempotency_key
    LIMIT 1;
    IF FOUND THEN
      RETURN v_existing;
    END IF;
  END IF;

  IF jsonb_typeof(p_allocations) <> 'array' OR jsonb_array_length(p_allocations) = 0 THEN
    RAISE EXCEPTION 'At least one crop listing allocation is required' USING ERRCODE = 'check_violation';
  END IF;

  -- Aggregate duplicate listing_ids and validate ownership + remaining quantity
  FOR v_agg IN
    SELECT
      (item->>'listing_id')::UUID AS listing_id,
      SUM((item->>'quantity_kg')::NUMERIC) AS req_qty
    FROM jsonb_array_elements(p_allocations) AS item
    GROUP BY (item->>'listing_id')::UUID
  LOOP
    IF v_agg.req_qty IS NULL OR v_agg.req_qty <= 0 THEN
      RAISE EXCEPTION 'Allocation quantity must be > 0' USING ERRCODE = 'check_violation';
    END IF;

    SELECT * INTO v_listing
    FROM public.crop_listings
    WHERE listing_id = v_agg.listing_id
      AND farmer_user_id = v_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Listing not found or not owned by user' USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF COALESCE(v_listing.remaining_quantity_kg, v_listing.quantity_kg, 0) < v_agg.req_qty THEN
      RAISE EXCEPTION 'Requested quantity exceeds remaining listing quantity' USING ERRCODE = 'check_violation';
    END IF;

    IF v_crop_name IS NULL THEN
      v_crop_name := v_listing.crop_name;
    END IF;

    v_total_kg := v_total_kg + v_agg.req_qty;
  END LOOP;

  IF p_vehicle_capacity_kg < v_total_kg THEN
    RAISE EXCEPTION 'Vehicle capacity must be >= total load (% kg)', v_total_kg USING ERRCODE = 'check_violation';
  END IF;

  v_bulk_id := public.generate_bf_bulk_id();

  BEGIN
    INSERT INTO public.transport_pools (
      creator_user_id, bulk_id, mandi_id, origin_location, destination_mandi_id,
      commodity, total_required_capacity, available_capacity, departure_window,
      status, transport_date, estimated_cost_inr, road_distance_km,
      road_duration_min, notes, selected_driver_id, idempotency_key
    ) VALUES (
      v_user_id, v_bulk_id, p_mandi_id,
      jsonb_build_object('mandi', trim(p_destination_mandi), 'lat', p_destination_lat, 'lon', p_destination_lon),
      p_mandi_id, COALESCE(v_crop_name, 'Crop'), p_vehicle_capacity_kg,
      p_vehicle_capacity_kg - v_total_kg,
      tstzrange(GREATEST(now(), p_transport_date::timestamptz), (p_transport_date + 1)::timestamptz, '[)'),
      'awaiting_driver', p_transport_date, p_estimated_cost_inr, p_road_distance_km,
      p_road_duration_min, p_notes, p_driver_id, p_idempotency_key
    )
    RETURNING * INTO v_pool;
  EXCEPTION WHEN unique_violation THEN
    IF p_idempotency_key IS NOT NULL THEN
      SELECT * INTO v_existing
      FROM public.transport_pools
      WHERE creator_user_id = v_user_id AND idempotency_key = p_idempotency_key
      LIMIT 1;
      IF FOUND THEN
        RETURN v_existing;
      END IF;
    END IF;
    RAISE;
  END;

  -- Reserve listing quantities and persist allocations
  FOR v_agg IN
    SELECT
      (item->>'listing_id')::UUID AS listing_id,
      SUM((item->>'quantity_kg')::NUMERIC) AS req_qty
    FROM jsonb_array_elements(p_allocations) AS item
    GROUP BY (item->>'listing_id')::UUID
  LOOP
    UPDATE public.crop_listings
    SET remaining_quantity_kg = COALESCE(remaining_quantity_kg, quantity_kg) - v_agg.req_qty,
        updated_at = now()
    WHERE listing_id = v_agg.listing_id
      AND farmer_user_id = v_user_id;

    INSERT INTO public.listing_allocations (
      listing_id, pool_id, farmer_user_id, allocated_quantity_kg, status
    ) VALUES (
      v_agg.listing_id, v_pool.pool_id, v_user_id, v_agg.req_qty, 'ALLOCATED'
    )
    ON CONFLICT (listing_id, pool_id) DO NOTHING;
  END LOOP;

  RETURN v_pool;
END;
$$;

-- 4. Remediate reserve_pool_capacity_atomic:
--    - Requires auth.uid()
--    - Validates pool_status IN ('open_for_joining', 'OPEN', 'confirmed')
--    - Idempotent on (pool_id, user_id, idempotency_key)
--    - Records audit row in pool_capacity_reservations
CREATE OR REPLACE FUNCTION public.reserve_pool_capacity_atomic(
  p_pool_id UUID,
  p_quantity_kg NUMERIC,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS public.transport_pools
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_pool public.transport_pools;
  v_remaining NUMERIC;
  v_existing_res public.pool_capacity_reservations;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_quantity_kg IS NULL OR p_quantity_kg <= 0 THEN
    RAISE EXCEPTION 'Quantity must be positive' USING ERRCODE = 'check_violation';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_existing_res
    FROM public.pool_capacity_reservations
    WHERE pool_id = p_pool_id AND user_id = v_user_id AND idempotency_key = p_idempotency_key
    LIMIT 1;
    IF FOUND THEN
      SELECT * INTO v_pool FROM public.transport_pools WHERE pool_id = p_pool_id;
      RETURN v_pool;
    END IF;
  END IF;

  SELECT * INTO v_pool
  FROM public.transport_pools
  WHERE pool_id = p_pool_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pool not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF lower(COALESCE(v_pool.status, '')) NOT IN ('open_for_joining', 'open', 'confirmed') THEN
    RAISE EXCEPTION 'Pool is not open for capacity reservations (status: %)', v_pool.status
      USING ERRCODE = 'check_violation';
  END IF;

  v_remaining := COALESCE(v_pool.available_capacity, 0);
  IF v_remaining < p_quantity_kg THEN
    RAISE EXCEPTION 'Insufficient remaining capacity (% kg available)', v_remaining USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.transport_pools
  SET available_capacity = available_capacity - p_quantity_kg,
      status = CASE
        WHEN available_capacity - p_quantity_kg <= 0 THEN 'full'
        ELSE status
      END,
      updated_at = now()
  WHERE pool_id = p_pool_id
  RETURNING * INTO v_pool;

  INSERT INTO public.pool_capacity_reservations (
    pool_id, user_id, quantity_kg, idempotency_key, payment_status
  ) VALUES (
    p_pool_id, v_user_id, p_quantity_kg, p_idempotency_key, 'PENDING_VERIFICATION'
  );

  RETURN v_pool;
END;
$$;

-- 5. Idempotent Pool Cancellation & Safe Quantity Restoration
CREATE OR REPLACE FUNCTION public.cancel_transport_pool_atomic(p_pool_id UUID)
RETURNS public.transport_pools
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_pool public.transport_pools;
  v_alloc RECORD;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_pool
  FROM public.transport_pools
  WHERE pool_id = p_pool_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pool not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_pool.creator_user_id <> v_user_id THEN
    RAISE EXCEPTION 'Only the pool creator can cancel this pool' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Idempotent: if already cancelled, return without double-restoration
  IF lower(COALESCE(v_pool.status, '')) = 'cancelled' THEN
    RETURN v_pool;
  END IF;

  UPDATE public.transport_pools
  SET status = 'cancelled',
      updated_at = now()
  WHERE pool_id = p_pool_id
  RETURNING * INTO v_pool;

  FOR v_alloc IN
    SELECT allocation_id, listing_id, allocated_quantity_kg
    FROM public.listing_allocations
    WHERE pool_id = p_pool_id AND status = 'ALLOCATED'
    FOR UPDATE
  LOOP
    UPDATE public.crop_listings
    SET remaining_quantity_kg = COALESCE(remaining_quantity_kg, 0) + v_alloc.allocated_quantity_kg,
        updated_at = now()
    WHERE listing_id = v_alloc.listing_id;

    UPDATE public.listing_allocations
    SET status = 'RELEASED',
        updated_at = now()
    WHERE allocation_id = v_alloc.allocation_id;
  END LOOP;

  RETURN v_pool;
END;
$$;

-- 6. Least-Privilege EXECUTE Grants
REVOKE ALL ON FUNCTION public.generate_bf_bulk_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_transport_pool_atomic(TEXT, UUID, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, DATE, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT, UUID, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reserve_pool_capacity_atomic(UUID, NUMERIC, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_transport_pool_atomic(UUID) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.generate_bf_bulk_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_transport_pool_atomic(TEXT, UUID, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, DATE, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT, UUID, JSONB) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reserve_pool_capacity_atomic(UUID, NUMERIC, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cancel_transport_pool_atomic(UUID) TO authenticated, service_role;
