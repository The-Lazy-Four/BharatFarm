-- Migration 030: Join Pool System (pool_bookings, payment_events, pool_booking_events, notifications, atomic RPCs)
-- Forward-only migration; does not modify applied migrations 001-029.

-- 1. pool_bookings
CREATE TABLE IF NOT EXISTS public.pool_bookings (
  booking_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_id UUID NOT NULL REFERENCES public.transport_pools(pool_id) ON DELETE CASCADE,
  farmer_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  listing_id UUID NOT NULL REFERENCES public.crop_listings(listing_id) ON DELETE RESTRICT,
  quantity_kg NUMERIC(12, 2) NOT NULL CHECK (quantity_kg > 0),
  pickup_lat DOUBLE PRECISION,
  pickup_lng DOUBLE PRECISION,
  pickup_label TEXT NOT NULL DEFAULT '',
  note TEXT,
  advance_paise BIGINT NOT NULL CHECK (advance_paise >= 0),
  estimated_cost_paise BIGINT NOT NULL CHECK (estimated_cost_paise >= 0),
  status TEXT NOT NULL DEFAULT 'pending_payment'
    CHECK (status IN ('pending_payment', 'confirmed', 'cancelled', 'expired', 'in_transit', 'delivered', 'refund_required')),
  hold_expires_at TIMESTAMPTZ NOT NULL,
  paid_at TIMESTAMPTZ,
  restored_at TIMESTAMPTZ,
  refund_required BOOLEAN NOT NULL DEFAULT false,
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One active booking per farmer per pool
CREATE UNIQUE INDEX IF NOT EXISTS idx_pool_bookings_one_active_per_farmer
  ON public.pool_bookings(pool_id, farmer_user_id)
  WHERE status IN ('pending_payment', 'confirmed');

CREATE UNIQUE INDEX IF NOT EXISTS idx_pool_bookings_idempotency
  ON public.pool_bookings(farmer_user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

ALTER TABLE public.pool_bookings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pool_bookings_owner_select" ON public.pool_bookings;
CREATE POLICY "pool_bookings_owner_select"
  ON public.pool_bookings
  FOR SELECT
  TO authenticated
  USING (auth.uid() = farmer_user_id);

REVOKE INSERT, UPDATE, DELETE ON public.pool_bookings FROM anon, authenticated;
GRANT SELECT ON public.pool_bookings TO authenticated;

-- 2. payment_events (idempotent webhook log, service_role only)
CREATE TABLE IF NOT EXISTS public.payment_events (
  event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_event_id TEXT NOT NULL UNIQUE,
  booking_id UUID NOT NULL REFERENCES public.pool_bookings(booking_id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  amount_paise BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.payment_events TO service_role;

-- 3. pool_booking_events (audit log)
CREATE TABLE IF NOT EXISTS public.pool_booking_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.pool_bookings(booking_id) ON DELETE CASCADE,
  actor_user_id UUID,
  action TEXT NOT NULL,
  quantity_kg NUMERIC(12, 2),
  previous_status TEXT,
  new_status TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.pool_booking_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pool_booking_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.pool_booking_events TO service_role;

-- 4. notifications (per-user Realtime)
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  read_at TIMESTAMPTZ,
  dedupe_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON public.notifications(user_id, created_at DESC);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notifications_owner_select" ON public.notifications;
CREATE POLICY "notifications_owner_select"
  ON public.notifications
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "notifications_owner_update" ON public.notifications;
CREATE POLICY "notifications_owner_update"
  ON public.notifications
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 5. release_expired_holds()
CREATE OR REPLACE FUNCTION public.release_expired_holds()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rec RECORD;
  v_count INTEGER := 0;
BEGIN
  FOR v_rec IN
    SELECT booking_id, pool_id, farmer_user_id, listing_id, quantity_kg
    FROM public.pool_bookings
    WHERE status = 'pending_payment'
      AND hold_expires_at <= now()
      AND restored_at IS NULL
    FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE public.pool_bookings
    SET status = 'expired',
        restored_at = now(),
        updated_at = now()
    WHERE booking_id = v_rec.booking_id;

    UPDATE public.transport_pools
    SET available_capacity = available_capacity + v_rec.quantity_kg,
        status = CASE WHEN lower(status) = 'full' THEN 'open_for_joining' ELSE status END,
        updated_at = now()
    WHERE pool_id = v_rec.pool_id;

    UPDATE public.crop_listings
    SET remaining_quantity_kg = COALESCE(remaining_quantity_kg, 0) + v_rec.quantity_kg,
        updated_at = now()
    WHERE listing_id = v_rec.listing_id;

    INSERT INTO public.pool_booking_events (booking_id, actor_user_id, action, quantity_kg, previous_status, new_status)
    VALUES (v_rec.booking_id, v_rec.farmer_user_id, 'HOLD_EXPIRED', v_rec.quantity_kg, 'pending_payment', 'expired');

    INSERT INTO public.notifications (user_id, type, payload, dedupe_key)
    VALUES (
      v_rec.farmer_user_id,
      'HOLD_EXPIRED',
      jsonb_build_object('booking_id', v_rec.booking_id, 'pool_id', v_rec.pool_id, 'quantity_kg', v_rec.quantity_kg),
      'hold_expired:' || v_rec.booking_id::text
    )
    ON CONFLICT (dedupe_key) DO NOTHING;

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

-- 6. join_pool_hold(...)
CREATE OR REPLACE FUNCTION public.join_pool_hold(
  p_pool_id UUID,
  p_listing_id UUID,
  p_quantity_kg NUMERIC,
  p_pickup_lat DOUBLE PRECISION,
  p_pickup_lng DOUBLE PRECISION,
  p_pickup_label TEXT,
  p_note TEXT,
  p_idempotency_key TEXT
)
RETURNS public.pool_bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_existing public.pool_bookings;
  v_pool public.transport_pools;
  v_listing public.crop_listings;
  v_booking public.pool_bookings;
  v_est_cost_paise BIGINT;
  v_advance_paise BIGINT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_quantity_kg IS NULL OR p_quantity_kg <= 0 THEN
    RAISE EXCEPTION 'Quantity must be > 0' USING ERRCODE = 'check_violation';
  END IF;

  PERFORM public.release_expired_holds();

  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.pool_bookings
    WHERE farmer_user_id = v_user_id AND idempotency_key = p_idempotency_key
    LIMIT 1;
    IF FOUND THEN
      RETURN v_existing;
    END IF;
  END IF;

  SELECT * INTO v_pool
  FROM public.transport_pools
  WHERE pool_id = p_pool_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pool not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF lower(COALESCE(v_pool.status, '')) <> 'open_for_joining' THEN
    RAISE EXCEPTION 'Pool is not open for joining (status: %)', v_pool.status USING ERRCODE = 'check_violation';
  END IF;

  IF COALESCE(v_pool.available_capacity, 0) < p_quantity_kg THEN
    RAISE EXCEPTION 'Insufficient pool capacity (% kg remaining)', v_pool.available_capacity USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_listing
  FROM public.crop_listings
  WHERE listing_id = p_listing_id AND farmer_user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Listing not found or not owned by user' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF COALESCE(v_listing.remaining_quantity_kg, 0) < p_quantity_kg THEN
    RAISE EXCEPTION 'Requested quantity exceeds listing remaining quantity' USING ERRCODE = 'check_violation';
  END IF;

  v_est_cost_paise := GREATEST(100, ROUND((p_quantity_kg * 2.0) * 100)::BIGINT);
  v_advance_paise := ROUND(v_est_cost_paise * 0.25)::BIGINT;

  INSERT INTO public.pool_bookings (
    pool_id, farmer_user_id, listing_id, quantity_kg,
    pickup_lat, pickup_lng, pickup_label, note,
    advance_paise, estimated_cost_paise, status, hold_expires_at, idempotency_key
  ) VALUES (
    p_pool_id, v_user_id, p_listing_id, p_quantity_kg,
    p_pickup_lat, p_pickup_lng, COALESCE(p_pickup_label, ''), p_note,
    v_advance_paise, v_est_cost_paise, 'pending_payment', now() + interval '10 minutes', p_idempotency_key
  )
  RETURNING * INTO v_booking;

  UPDATE public.transport_pools
  SET available_capacity = available_capacity - p_quantity_kg,
      status = CASE WHEN available_capacity - p_quantity_kg <= 0 THEN 'full' ELSE status END,
      updated_at = now()
  WHERE pool_id = p_pool_id;

  UPDATE public.crop_listings
  SET remaining_quantity_kg = remaining_quantity_kg - p_quantity_kg,
      updated_at = now()
  WHERE listing_id = p_listing_id AND farmer_user_id = v_user_id;

  INSERT INTO public.pool_booking_events (booking_id, actor_user_id, action, quantity_kg, previous_status, new_status)
  VALUES (v_booking.booking_id, v_user_id, 'HOLD_CREATED', p_quantity_kg, NULL, 'pending_payment');

  RETURN v_booking;
END;
$$;

-- 7. confirm_booking_paid(booking_id, provider_event_id) — service_role ONLY
CREATE OR REPLACE FUNCTION public.confirm_booking_paid(
  p_booking_id UUID,
  p_provider_event_id TEXT
)
RETURNS public.pool_bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_booking public.pool_bookings;
BEGIN
  IF EXISTS (SELECT 1 FROM public.payment_events WHERE provider_event_id = p_provider_event_id) THEN
    SELECT * INTO v_booking FROM public.pool_bookings WHERE booking_id = p_booking_id;
    RETURN v_booking;
  END IF;

  SELECT * INTO v_booking
  FROM public.pool_bookings
  WHERE booking_id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_booking.status <> 'pending_payment' OR v_booking.hold_expires_at <= now() THEN
    UPDATE public.pool_bookings
    SET refund_required = true,
        updated_at = now()
    WHERE booking_id = p_booking_id;
    RAISE EXCEPTION 'Hold already expired; flagged for refund review' USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.payment_events (provider_event_id, booking_id, event_type, amount_paise)
  VALUES (p_provider_event_id, p_booking_id, 'ADVANCE_PAID', v_booking.advance_paise);

  UPDATE public.pool_bookings
  SET status = 'confirmed',
      paid_at = now(),
      updated_at = now()
  WHERE booking_id = p_booking_id
  RETURNING * INTO v_booking;

  INSERT INTO public.pool_booking_events (booking_id, actor_user_id, action, quantity_kg, previous_status, new_status)
  VALUES (p_booking_id, v_booking.farmer_user_id, 'PAYMENT_CONFIRMED', v_booking.quantity_kg, 'pending_payment', 'confirmed');

  RETURN v_booking;
END;
$$;

-- 8. cancel_booking(booking_id, reason)
CREATE OR REPLACE FUNCTION public.cancel_booking(
  p_booking_id UUID,
  p_reason TEXT DEFAULT NULL
)
RETURNS public.pool_bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_booking public.pool_bookings;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_booking
  FROM public.pool_bookings
  WHERE booking_id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND OR v_booking.farmer_user_id <> v_user_id THEN
    RAISE EXCEPTION 'Booking not found or not owned by user' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_booking.status IN ('cancelled', 'expired') THEN
    RETURN v_booking;
  END IF;

  UPDATE public.pool_bookings
  SET status = 'cancelled',
      refund_required = (v_booking.paid_at IS NOT NULL),
      restored_at = COALESCE(restored_at, now()),
      updated_at = now()
  WHERE booking_id = p_booking_id
  RETURNING * INTO v_booking;

  IF v_booking.restored_at IS NOT NULL THEN
    UPDATE public.transport_pools
    SET available_capacity = available_capacity + v_booking.quantity_kg,
        status = CASE WHEN lower(status) = 'full' THEN 'open_for_joining' ELSE status END,
        updated_at = now()
    WHERE pool_id = v_booking.pool_id;

    UPDATE public.crop_listings
    SET remaining_quantity_kg = COALESCE(remaining_quantity_kg, 0) + v_booking.quantity_kg,
        updated_at = now()
    WHERE listing_id = v_booking.listing_id;
  END IF;

  INSERT INTO public.pool_booking_events (booking_id, actor_user_id, action, quantity_kg, previous_status, new_status)
  VALUES (p_booking_id, v_user_id, COALESCE(p_reason, 'BOOKING_CANCELLED'), v_booking.quantity_kg, v_booking.status, 'cancelled');

  RETURN v_booking;
END;
$$;

-- 9. Least-privilege EXECUTE grants
REVOKE ALL ON FUNCTION public.release_expired_holds() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.join_pool_hold(UUID, UUID, NUMERIC, DOUBLE PRECISION, DOUBLE PRECISION, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.confirm_booking_paid(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cancel_booking(UUID, TEXT) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.release_expired_holds() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.join_pool_hold(UUID, UUID, NUMERIC, DOUBLE PRECISION, DOUBLE PRECISION, TEXT, TEXT, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.confirm_booking_paid(UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.cancel_booking(UUID, TEXT) TO authenticated, service_role;
