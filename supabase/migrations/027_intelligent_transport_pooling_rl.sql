-- Migration 027: Intelligent Shared Transport Pooling, Road Access, Payments, Notifications & ML/RL Tracking
-- Extends existing transport_pools, transporter_profiles, vehicle_profiles, and adds:
--   - pool_code (BF-TP-2026-XXXXXX) unique searchable identifier
--   - Road access validation metadata on transport_pools
--   - pool_quantity_reservations (atomic capacity reservation with expiry)
--   - payment_orders, payment_events (immutable), refund_records
--   - notifications (idempotent, deep-linkable, read/unread)
--   - road_matrix_cache (TTL + provider version)
--   - driver_profiles
--   - model_inference_records & model_evaluation_records
--   - Atomic PostgreSQL RPCs for reserve_pool_capacity & confirm_pool_reservation

-- 1. Extend transport_pools with pool_code, road validation, and demo flag
ALTER TABLE IF EXISTS public.transport_pools
  ADD COLUMN IF NOT EXISTS pool_code TEXT,
  ADD COLUMN IF NOT EXISTS road_validation_status TEXT DEFAULT 'UNVERIFIED' CHECK (road_validation_status IN ('UNVERIFIED', 'VERIFIED', 'REJECTED')),
  ADD COLUMN IF NOT EXISTS snapped_lat DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS snapped_lng DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS road_name TEXT,
  ADD COLUMN IF NOT EXISTS road_class TEXT,
  ADD COLUMN IF NOT EXISTS snap_distance_m DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS routing_provider TEXT,
  ADD COLUMN IF NOT EXISTS validated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT FALSE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_transport_pools_pool_code_unique
  ON public.transport_pools (pool_code)
  WHERE pool_code IS NOT NULL;

-- 2. Driver profiles
CREATE TABLE IF NOT EXISTS public.driver_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transporter_id UUID NOT NULL REFERENCES public.transporter_profiles(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  license_number_masked TEXT,
  verification_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING', 'VERIFIED', 'REJECTED', 'SUSPENDED')),
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  rating NUMERIC(3,2) DEFAULT 4.50,
  completed_trips INTEGER NOT NULL DEFAULT 0,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.driver_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Drivers read own or transporter reads own drivers" ON public.driver_profiles;
CREATE POLICY "Drivers read own or transporter reads own drivers"
  ON public.driver_profiles FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.transporter_profiles tp
      WHERE tp.id = driver_profiles.transporter_id AND tp.user_id = auth.uid()
    )
    OR verification_status = 'VERIFIED'
  );

-- 3. Pool quantity reservations (atomic temporary hold before payment capture)
CREATE TABLE IF NOT EXISTS public.pool_quantity_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_id UUID NOT NULL REFERENCES public.transport_pools(id) ON DELETE CASCADE,
  farmer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  quantity_kg NUMERIC(12,2) NOT NULL CHECK (quantity_kg > 0),
  total_amount_paise BIGINT NOT NULL CHECK (total_amount_paise >= 0),
  advance_amount_paise BIGINT NOT NULL CHECK (advance_amount_paise >= 0),
  status TEXT NOT NULL DEFAULT 'RESERVED' CHECK (status IN ('RESERVED', 'CONFIRMED', 'EXPIRED', 'CANCELLED', 'FAILED')),
  expires_at TIMESTAMPTZ NOT NULL,
  idempotency_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_pool_reservations_idempotency
  ON public.pool_quantity_reservations (farmer_id, idempotency_key);

CREATE INDEX IF NOT EXISTS idx_pool_reservations_pool_status
  ON public.pool_quantity_reservations (pool_id, status, expires_at);

ALTER TABLE public.pool_quantity_reservations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Farmers read own reservations" ON public.pool_quantity_reservations;
CREATE POLICY "Farmers read own reservations"
  ON public.pool_quantity_reservations FOR SELECT TO authenticated
  USING (auth.uid() = farmer_id);

-- 4. Payment orders, immutable payment events, and refund records (integer paise)
CREATE TABLE IF NOT EXISTS public.payment_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id UUID NOT NULL REFERENCES public.pool_quantity_reservations(id) ON DELETE RESTRICT,
  pool_id UUID NOT NULL REFERENCES public.transport_pools(id) ON DELETE RESTRICT,
  farmer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  provider TEXT NOT NULL DEFAULT 'razorpay_test',
  provider_order_id TEXT NOT NULL,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'CREATED' CHECK (status IN ('CREATED', 'AUTHORIZED', 'CAPTURED', 'FAILED', 'REFUNDED')),
  idempotency_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_orders_provider_order
  ON public.payment_orders (provider, provider_order_id);

ALTER TABLE public.payment_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Farmers read own payment orders" ON public.payment_orders;
CREATE POLICY "Farmers read own payment orders"
  ON public.payment_orders FOR SELECT TO authenticated
  USING (auth.uid() = farmer_id);

CREATE TABLE IF NOT EXISTS public.payment_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_order_id UUID NOT NULL REFERENCES public.payment_orders(id) ON DELETE RESTRICT,
  event_type TEXT NOT NULL,
  webhook_event_id TEXT,
  signature_verified BOOLEAN NOT NULL DEFAULT FALSE,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_events_webhook_unique
  ON public.payment_events (webhook_event_id)
  WHERE webhook_event_id IS NOT NULL;

ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.refund_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_order_id UUID NOT NULL REFERENCES public.payment_orders(id) ON DELETE RESTRICT,
  farmer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PROCESSED', 'FAILED')),
  provider_refund_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.refund_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Farmers read own refunds" ON public.refund_records;
CREATE POLICY "Farmers read own refunds"
  ON public.refund_records FOR SELECT TO authenticated
  USING (auth.uid() = farmer_id);

-- 5. Notifications (idempotent, deep-linkable)
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  pool_id UUID REFERENCES public.transport_pools(id) ON DELETE SET NULL,
  pool_code TEXT,
  deep_link TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  idempotency_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_idempotency
  ON public.notifications (user_id, idempotency_key);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own notifications" ON public.notifications;
CREATE POLICY "Users read own notifications"
  ON public.notifications FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own notifications" ON public.notifications;
CREATE POLICY "Users update own notifications"
  ON public.notifications FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 6. Road matrix cache
CREATE TABLE IF NOT EXISTS public.road_matrix_cache (
  cache_key TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  provider_version TEXT NOT NULL,
  distances_km JSONB NOT NULL,
  durations_min JSONB NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.road_matrix_cache ENABLE ROW LEVEL SECURITY;

-- 7. ML/RL inference & evaluation records
CREATE TABLE IF NOT EXISTS public.model_inference_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id TEXT NOT NULL,
  farmer_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  model_name TEXT NOT NULL,
  model_version TEXT NOT NULL,
  model_mode TEXT NOT NULL,
  candidate_actions JSONB NOT NULL DEFAULT '[]'::jsonb,
  selected_action JSONB NOT NULL DEFAULT '{}'::jsonb,
  propensity DOUBLE PRECISION,
  inference_latency_ms DOUBLE PRECISION,
  fallback_used BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.model_inference_records ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.model_evaluation_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  model_name TEXT NOT NULL,
  model_version TEXT NOT NULL,
  algorithm TEXT NOT NULL,
  dataset_type TEXT NOT NULL CHECK (dataset_type IN ('SIMULATION', 'HISTORICAL_PUBLIC', 'REAL_OPERATIONAL')),
  metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
  artifact_path TEXT,
  artifact_sha256 TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.model_evaluation_records ENABLE ROW LEVEL SECURITY;

-- 8. Atomic PostgreSQL RPC: reserve_pool_capacity
CREATE OR REPLACE FUNCTION public.reserve_pool_capacity(
  p_pool_id UUID,
  p_farmer_id UUID,
  p_qty_kg NUMERIC,
  p_total_amount_paise BIGINT,
  p_advance_amount_paise BIGINT,
  p_expires_at TIMESTAMPTZ,
  p_idempotency_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_pool RECORD;
  v_existing RECORD;
  v_reserved_kg NUMERIC;
  v_confirmed_kg NUMERIC;
  v_capacity_kg NUMERIC;
  v_remaining_kg NUMERIC;
  v_reservation_id UUID;
BEGIN
  IF p_qty_kg <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_QUANTITY');
  END IF;

  -- Idempotency check
  SELECT * INTO v_existing
  FROM public.pool_quantity_reservations
  WHERE farmer_id = p_farmer_id AND idempotency_key = p_idempotency_key;

  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'reservation_id', v_existing.id, 'idempotent', true, 'status', v_existing.status);
  END IF;

  -- Row lock on transport_pools to prevent concurrent overbooking
  SELECT * INTO v_pool
  FROM public.transport_pools
  WHERE id = p_pool_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'POOL_NOT_FOUND');
  END IF;

  IF v_pool.status NOT IN ('OPEN') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'POOL_NOT_OPEN', 'status', v_pool.status);
  END IF;

  -- Release expired reservations for this pool
  UPDATE public.pool_quantity_reservations
  SET status = 'EXPIRED', updated_at = NOW()
  WHERE pool_id = p_pool_id AND status = 'RESERVED' AND expires_at < NOW();

  SELECT COALESCE(SUM(quantity_kg), 0) INTO v_reserved_kg
  FROM public.pool_quantity_reservations
  WHERE pool_id = p_pool_id AND status = 'RESERVED';

  v_confirmed_kg := COALESCE(v_pool.confirmed_qty_kg, 0);
  v_capacity_kg := COALESCE(v_pool.vehicle_capacity_kg, v_pool.total_capacity_kg, 0);
  v_remaining_kg := v_capacity_kg - v_confirmed_kg - v_reserved_kg;

  IF p_qty_kg > v_remaining_kg THEN
    RETURN jsonb_build_object('ok', false, 'error', 'INSUFFICIENT_CAPACITY', 'remaining_kg', GREATEST(v_remaining_kg, 0));
  END IF;

  INSERT INTO public.pool_quantity_reservations (
    pool_id, farmer_id, quantity_kg, total_amount_paise, advance_amount_paise, status, expires_at, idempotency_key
  ) VALUES (
    p_pool_id, p_farmer_id, p_qty_kg, p_total_amount_paise, p_advance_amount_paise, 'RESERVED', p_expires_at, p_idempotency_key
  )
  RETURNING id INTO v_reservation_id;

  RETURN jsonb_build_object(
    'ok', true,
    'reservation_id', v_reservation_id,
    'remaining_kg', v_remaining_kg - p_qty_kg
  );
END;
$$;
