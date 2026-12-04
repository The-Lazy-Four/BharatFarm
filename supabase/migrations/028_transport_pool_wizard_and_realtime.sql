-- Migration 028: Create Transport Pool Wizard, Status State Machine, Atomic RPCs & Realtime
-- Forward-only migration; does not alter applied migrations (001-027).

-- 1. Canonical Mandis Reference Table (populated read-only from Smart Mandi / AGMARKNET + cached geocoding)
CREATE TABLE IF NOT EXISTS public.mandis (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  canonical_key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  district TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '',
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  coordinate_source TEXT NOT NULL DEFAULT 'UNAVAILABLE',
  is_approximate BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mandis_name_district ON public.mandis (lower(name), lower(district));

ALTER TABLE public.mandis ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mandis_public_read" ON public.mandis;
CREATE POLICY "mandis_public_read"
  ON public.mandis
  FOR SELECT
  TO authenticated, anon
  USING (true);

-- 2. Per-User Server-Side Wizard Drafts
CREATE TABLE IF NOT EXISTS public.pool_wizard_drafts (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  step INTEGER NOT NULL DEFAULT 0 CHECK (step BETWEEN 0 AND 3),
  draft_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.pool_wizard_drafts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pool_wizard_drafts_owner_all" ON public.pool_wizard_drafts;
CREATE POLICY "pool_wizard_drafts_owner_all"
  ON public.pool_wizard_drafts
  FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 3. Sequence for Bulk ID: BF-BULK-{YYYY}-{6 digits}
CREATE SEQUENCE IF NOT EXISTS public.bf_bulk_pool_seq START 1 INCREMENT 1;

CREATE OR REPLACE FUNCTION public.generate_bf_bulk_id()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  seq_val BIGINT;
BEGIN
  seq_val := nextval('public.bf_bulk_pool_seq');
  RETURN 'BF-BULK-' || to_char(now(), 'YYYY') || '-' || lpad(seq_val::text, 6, '0');
END;
$$;

-- 4. Extend transport_pools with Wizard & Capacity Guardrails
ALTER TABLE public.transport_pools
  ADD COLUMN IF NOT EXISTS bulk_id TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS mandi_id UUID REFERENCES public.mandis(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS transport_date DATE,
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS estimated_cost_inr NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS road_distance_km NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS road_duration_min NUMERIC(10, 1),
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS selected_driver_id UUID;

CREATE UNIQUE INDEX IF NOT EXISTS idx_transport_pools_creator_idempotency
  ON public.transport_pools(creator_user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- Expand status CHECK constraint to include wizard states
ALTER TABLE public.transport_pools DROP CONSTRAINT IF EXISTS transport_pools_status_check;
ALTER TABLE public.transport_pools
  ADD CONSTRAINT transport_pools_status_check
  CHECK (status IN (
    'DRAFT', 'OPEN', 'FULL', 'CONFIRMED', 'IN_TRANSIT', 'COMPLETED', 'CANCELLED', 'EXPIRED',
    'draft', 'awaiting_driver', 'confirmed', 'open_for_joining', 'full', 'in_transit', 'completed', 'cancelled', 'rejected'
  ));

-- 5. Status Transition Enforcement Trigger
CREATE OR REPLACE FUNCTION public.enforce_transport_pool_status_transition()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  old_s TEXT := lower(COALESCE(OLD.status, 'draft'));
  new_s TEXT := lower(COALESCE(NEW.status, 'draft'));
BEGIN
  IF old_s = new_s THEN
    RETURN NEW;
  END IF;

  IF (old_s = 'draft' AND new_s IN ('awaiting_driver', 'cancelled'))
     OR (old_s = 'awaiting_driver' AND new_s IN ('confirmed', 'rejected', 'cancelled'))
     OR (old_s = 'confirmed' AND new_s IN ('open_for_joining', 'full', 'cancelled'))
     OR (old_s IN ('open_for_joining', 'open') AND new_s IN ('full', 'in_transit', 'cancelled'))
     OR (old_s = 'full' AND new_s IN ('in_transit', 'open_for_joining', 'cancelled'))
     OR (old_s = 'in_transit' AND new_s IN ('completed', 'cancelled'))
  THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Illegal transport_pools status transition from % to %', OLD.status, NEW.status
    USING ERRCODE = 'check_violation';
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_transport_pool_status ON public.transport_pools;
CREATE TRIGGER trg_enforce_transport_pool_status
  BEFORE UPDATE OF status ON public.transport_pools
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_transport_pool_status_transition();

-- 6. Atomic Pool Creation RPC (SECURITY DEFINER, auth.uid() checked, idempotent)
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
  p_allocations JSONB -- Array of { listing_id: uuid, quantity_kg: numeric }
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
  v_item JSONB;
  v_listing RECORD;
  v_req_qty NUMERIC;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege';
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

  IF p_transport_date < CURRENT_DATE THEN
    RAISE EXCEPTION 'Transport date cannot be in the past' USING ERRCODE = 'check_violation';
  END IF;

  IF jsonb_typeof(p_allocations) <> 'array' OR jsonb_array_length(p_allocations) = 0 THEN
    RAISE EXCEPTION 'At least one crop listing allocation is required' USING ERRCODE = 'check_violation';
  END IF;

  -- Lock and validate each listing
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_allocations)
  LOOP
    v_req_qty := (v_item->>'quantity_kg')::NUMERIC;
    IF v_req_qty IS NULL OR v_req_qty <= 0 THEN
      RAISE EXCEPTION 'Allocation quantity must be > 0' USING ERRCODE = 'check_violation';
    END IF;

    SELECT * INTO v_listing
    FROM public.crop_listings
    WHERE listing_id = (v_item->>'listing_id')::UUID
      AND farmer_user_id = v_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Listing not found or not owned by user' USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF COALESCE(v_listing.remaining_quantity_kg, v_listing.quantity_kg, 0) < v_req_qty THEN
      RAISE EXCEPTION 'Requested quantity exceeds remaining listing quantity' USING ERRCODE = 'check_violation';
    END IF;

    IF v_crop_name IS NULL THEN
      v_crop_name := v_listing.crop_name;
    END IF;

    v_total_kg := v_total_kg + v_req_qty;
  END LOOP;

  IF p_vehicle_capacity_kg < v_total_kg THEN
    RAISE EXCEPTION 'Vehicle capacity must be >= total load (% kg)', v_total_kg USING ERRCODE = 'check_violation';
  END IF;

  v_bulk_id := public.generate_bf_bulk_id();

  INSERT INTO public.transport_pools (
    creator_user_id,
    bulk_id,
    mandi_id,
    origin_location,
    destination_mandi_id,
    commodity,
    total_required_capacity,
    available_capacity,
    departure_window,
    status,
    transport_date,
    estimated_cost_inr,
    road_distance_km,
    road_duration_min,
    notes,
    selected_driver_id,
    idempotency_key
  ) VALUES (
    v_user_id,
    v_bulk_id,
    p_mandi_id,
    jsonb_build_object('mandi', trim(p_destination_mandi), 'lat', p_destination_lat, 'lon', p_destination_lon),
    p_mandi_id,
    COALESCE(v_crop_name, 'Crop'),
    p_vehicle_capacity_kg,
    p_vehicle_capacity_kg - v_total_kg,
    tstzrange(GREATEST(now(), p_transport_date::timestamptz), (p_transport_date + 1)::timestamptz, '[)'),
    'awaiting_driver',
    p_transport_date,
    p_estimated_cost_inr,
    p_road_distance_km,
    p_road_duration_min,
    p_notes,
    p_driver_id,
    p_idempotency_key
  )
  RETURNING * INTO v_pool;

  -- Reserve listing quantities
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_allocations)
  LOOP
    v_req_qty := (v_item->>'quantity_kg')::NUMERIC;
    UPDATE public.crop_listings
    SET remaining_quantity_kg = COALESCE(remaining_quantity_kg, quantity_kg) - v_req_qty,
        updated_at = now()
    WHERE listing_id = (v_item->>'listing_id')::UUID;
  END LOOP;

  RETURN v_pool;
END;
$$;

-- 7. Atomic Capacity Reservation RPC (SELECT ... FOR UPDATE)
CREATE OR REPLACE FUNCTION public.reserve_pool_capacity_atomic(
  p_pool_id UUID,
  p_quantity_kg NUMERIC
)
RETURNS public.transport_pools
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pool public.transport_pools;
  v_remaining NUMERIC;
BEGIN
  IF p_quantity_kg IS NULL OR p_quantity_kg <= 0 THEN
    RAISE EXCEPTION 'Quantity must be positive' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_pool
  FROM public.transport_pools
  WHERE pool_id = p_pool_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pool not found' USING ERRCODE = 'no_data_found';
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

  RETURN v_pool;
END;
$$;
