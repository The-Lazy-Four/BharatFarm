-- ============================================================================
-- BharatFarm Step 1: Market Intelligence & Shared Logistics Execution
-- Extends 014_create_transport_logistics_foundation.sql without duplicating
-- existing tables (profiles, mandi_locations, transport_provider_profiles,
-- transport_drivers, transport_vehicles, transport_pools, transport_pool_members).
-- ============================================================================

-- 1. Mandi Price Snapshots (auditable market price history, separate from buyer_orders)
CREATE TABLE IF NOT EXISTS public.mandi_price_snapshots (
  snapshot_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mandi_id UUID REFERENCES public.mandi_locations(mandi_id) ON DELETE SET NULL,
  state TEXT NOT NULL,
  district TEXT NOT NULL,
  market TEXT NOT NULL,
  commodity TEXT NOT NULL,
  variety TEXT NOT NULL DEFAULT '—',
  grade TEXT NOT NULL DEFAULT '—',
  unit TEXT NOT NULL DEFAULT 'INR/Quintal',
  arrival_date DATE,
  min_price NUMERIC(12, 2),
  max_price NUMERIC(12, 2),
  modal_price NUMERIC(12, 2),
  source TEXT NOT NULL,
  is_historical BOOLEAN NOT NULL DEFAULT false,
  is_stale BOOLEAN NOT NULL DEFAULT false,
  suspicious BOOLEAN NOT NULL DEFAULT false,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  raw_record JSONB
);

CREATE INDEX IF NOT EXISTS idx_mandi_price_snapshots_lookup
  ON public.mandi_price_snapshots(state, district, market, commodity, arrival_date DESC);
CREATE INDEX IF NOT EXISTS idx_mandi_price_snapshots_fetched_at
  ON public.mandi_price_snapshots(fetched_at DESC);

-- 2. Weather Snapshots (used for delivery timing and spoilage risk)
CREATE TABLE IF NOT EXISTS public.weather_snapshots (
  weather_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mandi_id UUID REFERENCES public.mandi_locations(mandi_id) ON DELETE SET NULL,
  latitude NUMERIC(9, 6) NOT NULL,
  longitude NUMERIC(9, 6) NOT NULL,
  forecast_timestamp TIMESTAMPTZ NOT NULL,
  temperature_c NUMERIC(5, 2),
  relative_humidity_pct NUMERIC(5, 2),
  precipitation_probability_pct NUMERIC(5, 2),
  rainfall_mm NUMERIC(7, 2),
  wind_speed_kmh NUMERIC(6, 2),
  weather_code INTEGER,
  source TEXT NOT NULL,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_weather_snapshots_coords_time
  ON public.weather_snapshots(latitude, longitude, forecast_timestamp DESC);

-- 3. Verified Buyer Orders (kept strictly separate from market arrivals/prices)
CREATE TABLE IF NOT EXISTS public.buyer_orders (
  order_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  mandi_id UUID REFERENCES public.mandi_locations(mandi_id) ON DELETE RESTRICT,
  commodity TEXT NOT NULL CHECK (char_length(trim(commodity)) BETWEEN 2 AND 120),
  variety TEXT,
  grade TEXT,
  required_quantity_quintals NUMERIC(12, 2) NOT NULL CHECK (required_quantity_quintals > 0),
  offered_price_per_quintal NUMERIC(12, 2) NOT NULL CHECK (offered_price_per_quintal > 0),
  delivery_window TSTZRANGE NOT NULL CHECK (NOT isempty(delivery_window)),
  is_verified BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN', 'PARTIALLY_FILLED', 'FILLED', 'EXPIRED', 'CANCELLED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_buyer_orders_commodity_status
  ON public.buyer_orders(commodity, status);
CREATE INDEX IF NOT EXISTS idx_buyer_orders_buyer_user_id
  ON public.buyer_orders(buyer_user_id);

-- 4. Transport Quotations
CREATE TABLE IF NOT EXISTS public.transport_quotes (
  quote_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_id UUID NOT NULL REFERENCES public.transport_pools(pool_id) ON DELETE RESTRICT,
  provider_id UUID NOT NULL REFERENCES public.transport_provider_profiles(provider_id) ON DELETE RESTRICT,
  vehicle_id UUID NOT NULL REFERENCES public.transport_vehicles(vehicle_id) ON DELETE RESTRICT,
  quoted_amount_inr NUMERIC(12, 2) NOT NULL CHECK (quoted_amount_inr > 0),
  valid_until TIMESTAMPTZ NOT NULL,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'WITHDRAWN')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_transport_quotes_pool_status
  ON public.transport_quotes(pool_id, status);

-- 5. Transport Trips (lifecycle + estimated vs actual cost separation)
CREATE TABLE IF NOT EXISTS public.transport_trips (
  trip_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_id UUID NOT NULL UNIQUE REFERENCES public.transport_pools(pool_id) ON DELETE RESTRICT,
  quote_id UUID REFERENCES public.transport_quotes(quote_id) ON DELETE RESTRICT,
  provider_id UUID REFERENCES public.transport_provider_profiles(provider_id) ON DELETE RESTRICT,
  vehicle_id UUID REFERENCES public.transport_vehicles(vehicle_id) ON DELETE RESTRICT,
  driver_id UUID REFERENCES public.transport_drivers(driver_id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'REQUESTED'
    CHECK (status IN (
      'REQUESTED', 'GROUP_FORMING', 'POOL_READY', 'VEHICLE_SEARCHING',
      'QUOTATION_RECEIVED', 'BOOKING_CONFIRMED', 'PICKUP_IN_PROGRESS',
      'IN_TRANSIT', 'DELIVERED', 'SETTLED',
      'CANCELLED', 'FAILED', 'TIMED_OUT'
    )),
  estimated_distance_km NUMERIC(10, 2),
  estimated_duration_min NUMERIC(10, 2),
  estimated_cost_inr NUMERIC(12, 2),
  actual_cost_inr NUMERIC(12, 2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_transport_trips_status ON public.transport_trips(status);

-- 6. Trip Stops
CREATE TABLE IF NOT EXISTS public.trip_stops (
  stop_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.transport_trips(trip_id) ON DELETE CASCADE,
  pool_member_id UUID REFERENCES public.transport_pool_members(member_id) ON DELETE RESTRICT,
  stop_order INTEGER NOT NULL CHECK (stop_order > 0),
  stop_type TEXT NOT NULL CHECK (stop_type IN ('PICKUP', 'DELIVERY')),
  location JSONB NOT NULL CHECK (jsonb_typeof(location) = 'object'),
  estimated_arrival TIMESTAMPTZ,
  actual_arrival TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'ARRIVED', 'COMPLETED', 'SKIPPED')),
  UNIQUE (trip_id, stop_order)
);

-- 7. Route Plans (OSRM + OR-Tools metadata)
CREATE TABLE IF NOT EXISTS public.route_plans (
  route_plan_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.transport_trips(trip_id) ON DELETE CASCADE,
  routing_provider TEXT NOT NULL DEFAULT 'OSRM',
  optimizer TEXT NOT NULL DEFAULT 'OR_TOOLS',
  total_distance_km NUMERIC(10, 2) NOT NULL,
  total_duration_min NUMERIC(10, 2) NOT NULL,
  geometry_geojson JSONB,
  is_optimal BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. Delivery Records (actual quantities & spoilage)
CREATE TABLE IF NOT EXISTS public.delivery_records (
  delivery_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.transport_trips(trip_id) ON DELETE RESTRICT,
  pool_member_id UUID NOT NULL REFERENCES public.transport_pool_members(member_id) ON DELETE RESTRICT,
  actual_pickup_qty_quintals NUMERIC(12, 2) NOT NULL CHECK (actual_pickup_qty_quintals >= 0),
  actual_delivered_qty_quintals NUMERIC(12, 2) NOT NULL CHECK (actual_delivered_qty_quintals >= 0),
  spoilage_qty_quintals NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (spoilage_qty_quintals >= 0),
  delivered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  notes TEXT,
  UNIQUE (trip_id, pool_member_id)
);

-- 9. Sale Records (actual sale price & market fees)
CREATE TABLE IF NOT EXISTS public.sale_records (
  sale_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_id UUID NOT NULL REFERENCES public.delivery_records(delivery_id) ON DELETE RESTRICT,
  mandi_id UUID NOT NULL REFERENCES public.mandi_locations(mandi_id) ON DELETE RESTRICT,
  buyer_order_id UUID REFERENCES public.buyer_orders(order_id) ON DELETE SET NULL,
  sold_qty_quintals NUMERIC(12, 2) NOT NULL CHECK (sold_qty_quintals > 0),
  actual_price_per_quintal NUMERIC(12, 2) NOT NULL CHECK (actual_price_per_quintal >= 0),
  market_fees_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (market_fees_inr >= 0),
  sold_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 10. Farmer Payouts
CREATE TABLE IF NOT EXISTS public.farmer_payouts (
  payout_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id UUID NOT NULL REFERENCES public.sale_records(sale_id) ON DELETE RESTRICT,
  farmer_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  gross_amount_inr NUMERIC(12, 2) NOT NULL CHECK (gross_amount_inr >= 0),
  transport_share_inr NUMERIC(12, 2) NOT NULL CHECK (transport_share_inr >= 0),
  other_deductions_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (other_deductions_inr >= 0),
  net_payout_inr NUMERIC(12, 2) NOT NULL,
  payout_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (payout_status IN ('PENDING', 'PROCESSING', 'SETTLED', 'FAILED')),
  settled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 11. Auditable Decision Logs (for Step 1 explainability & future Step 2 RL)
CREATE TABLE IF NOT EXISTS public.decision_logs (
  decision_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  input_snapshot JSONB NOT NULL,
  eligible_markets JSONB NOT NULL,
  selected_mandi_id UUID REFERENCES public.mandi_locations(mandi_id) ON DELETE SET NULL,
  estimated_net_return_inr NUMERIC(12, 2),
  estimated_transport_cost_inr NUMERIC(12, 2),
  data_freshness JSONB NOT NULL,
  optimizer_version TEXT NOT NULL,
  user_action TEXT,
  human_override_reason TEXT,
  actual_outcome JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Migration 018 may have created the shared decision_logs table first with
-- actor_user_id/decision_timestamp instead of the Phase 1 farmer columns.
-- Reconcile those two shapes before creating the farmer/time index or RLS.
ALTER TABLE public.decision_logs
  ADD COLUMN IF NOT EXISTS farmer_user_id UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS input_snapshot JSONB,
  ADD COLUMN IF NOT EXISTS eligible_markets JSONB,
  ADD COLUMN IF NOT EXISTS selected_mandi_id UUID REFERENCES public.mandi_locations(mandi_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS estimated_net_return_inr NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS estimated_transport_cost_inr NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS data_freshness JSONB,
  ADD COLUMN IF NOT EXISTS optimizer_version TEXT,
  ADD COLUMN IF NOT EXISTS user_action TEXT,
  ADD COLUMN IF NOT EXISTS human_override_reason TEXT;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'decision_logs' AND column_name = 'actor_user_id'
  ) THEN
    EXECUTE 'UPDATE public.decision_logs SET farmer_user_id = actor_user_id WHERE farmer_user_id IS NULL AND actor_user_id IS NOT NULL';
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_decision_logs_farmer_created
  ON public.decision_logs(farmer_user_id, created_at DESC);

-- ============================================================================
-- Row Level Security (RLS)
-- ============================================================================
ALTER TABLE public.mandi_price_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weather_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buyer_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transport_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transport_trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_stops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.route_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farmer_payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.decision_logs ENABLE ROW LEVEL SECURITY;

-- Public read for market & weather snapshots (non-PII reference data)
CREATE POLICY "Authenticated read mandi snapshots"
  ON public.mandi_price_snapshots FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated read weather snapshots"
  ON public.weather_snapshots FOR SELECT TO authenticated USING (true);

-- Buyer orders: buyers manage own; authenticated users can read verified open orders
CREATE POLICY "Read verified or own buyer orders"
  ON public.buyer_orders FOR SELECT TO authenticated
  USING (is_verified = true OR buyer_user_id = auth.uid() OR public.is_transport_admin());
CREATE POLICY "Buyers insert own orders"
  ON public.buyer_orders FOR INSERT TO authenticated
  WITH CHECK (buyer_user_id = auth.uid());
CREATE POLICY "Buyers update own orders"
  ON public.buyer_orders FOR UPDATE TO authenticated
  USING (buyer_user_id = auth.uid() OR public.is_transport_admin());

-- Decision logs: farmers read/insert own; admins read all
CREATE POLICY "Farmers read own decision logs"
  ON public.decision_logs FOR SELECT TO authenticated
  USING (farmer_user_id = auth.uid() OR public.is_transport_admin());
CREATE POLICY "Farmers insert own decision logs"
  ON public.decision_logs FOR INSERT TO authenticated
  WITH CHECK (farmer_user_id = auth.uid());

-- Farmer payouts: farmers read own; admins manage
CREATE POLICY "Farmers read own payouts"
  ON public.farmer_payouts FOR SELECT TO authenticated
  USING (farmer_user_id = auth.uid() OR public.is_transport_admin());

-- ============================================================================
-- Atomic Transport Pool Join & Leave RPCs (prevents overbooking & race conditions)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.join_transport_pool(
  p_pool_id UUID,
  p_quantity_quintals NUMERIC,
  p_pickup_location JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_pool RECORD;
  v_existing RECORD;
  v_new_available NUMERIC(12, 2);
  v_new_status TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Authentication required', 'code', 'UNAUTHORIZED');
  END IF;

  IF p_quantity_quintals IS NULL OR p_quantity_quintals <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Quantity must be positive', 'code', 'INVALID_QUANTITY');
  END IF;

  SELECT * INTO v_pool
  FROM public.transport_pools
  WHERE pool_id = p_pool_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Transport pool not found', 'code', 'NOT_FOUND');
  END IF;

  IF upper(v_pool.departure_window) <= now() THEN
    RETURN jsonb_build_object('success', false, 'error', 'Transport pool departure window has expired', 'code', 'POOL_EXPIRED');
  END IF;

  IF v_pool.status <> 'OPEN' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Transport pool is not open', 'code', 'POOL_NOT_OPEN');
  END IF;

  SELECT * INTO v_existing
  FROM public.transport_pool_members
  WHERE pool_id = p_pool_id AND farmer_user_id = v_user_id;

  IF FOUND AND v_existing.membership_status IN ('PENDING', 'CONFIRMED') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Already a member of this pool', 'code', 'DUPLICATE_MEMBER');
  END IF;

  IF v_pool.available_capacity < p_quantity_quintals THEN
    RETURN jsonb_build_object('success', false, 'error', 'Insufficient pool capacity', 'code', 'CAPACITY_EXCEEDED');
  END IF;

  v_new_available := v_pool.available_capacity - p_quantity_quintals;
  v_new_status := CASE WHEN v_new_available = 0 THEN 'FULL' ELSE v_pool.status END;

  PERFORM set_config('app.transport_capacity_mutation', 'on', true);

  UPDATE public.transport_pools
  SET available_capacity = v_new_available,
      status = v_new_status
  WHERE pool_id = p_pool_id;

  IF FOUND THEN
    UPDATE public.transport_pool_members
    SET quantity_quintals = p_quantity_quintals,
        pickup_location = p_pickup_location,
        membership_status = 'CONFIRMED'
    WHERE member_id = v_existing.member_id;
  ELSE
    INSERT INTO public.transport_pool_members (
      pool_id, farmer_user_id, quantity_quintals, pickup_location, membership_status
    ) VALUES (
      p_pool_id, v_user_id, p_quantity_quintals, p_pickup_location, 'CONFIRMED'
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'pool_id', p_pool_id,
    'available_capacity', v_new_available,
    'status', v_new_status
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.leave_transport_pool(
  p_pool_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_pool RECORD;
  v_member RECORD;
  v_new_available NUMERIC(12, 2);
  v_new_status TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Authentication required', 'code', 'UNAUTHORIZED');
  END IF;

  SELECT * INTO v_pool
  FROM public.transport_pools
  WHERE pool_id = p_pool_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Transport pool not found', 'code', 'NOT_FOUND');
  END IF;

  IF v_pool.status NOT IN ('OPEN', 'FULL') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Cannot leave pool in current status', 'code', 'POOL_LOCKED');
  END IF;

  SELECT * INTO v_member
  FROM public.transport_pool_members
  WHERE pool_id = p_pool_id AND farmer_user_id = v_user_id AND membership_status IN ('PENDING', 'CONFIRMED')
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Active membership not found', 'code', 'NOT_FOUND');
  END IF;

  v_new_available := LEAST(v_pool.total_required_capacity, v_pool.available_capacity + v_member.quantity_quintals);
  v_new_status := CASE WHEN v_pool.status = 'FULL' AND v_new_available > 0 THEN 'OPEN' ELSE v_pool.status END;

  PERFORM set_config('app.transport_capacity_mutation', 'on', true);

  UPDATE public.transport_pools
  SET available_capacity = v_new_available,
      status = v_new_status
  WHERE pool_id = p_pool_id;

  UPDATE public.transport_pool_members
  SET membership_status = 'LEFT'
  WHERE member_id = v_member.member_id;

  RETURN jsonb_build_object(
    'success', true,
    'pool_id', p_pool_id,
    'available_capacity', v_new_available,
    'status', v_new_status
  );
END;
$$;
