-- Test-mode join path for legacy pools without a generated bulk_id.
-- The caller must simulate the test payment in the UI before calling this RPC.
-- This service-role-only wrapper runs the existing atomic hold and payment
-- confirmation in one transaction, so capacity is released only after success.

CREATE OR REPLACE FUNCTION public.join_pool_test_payment_for_user(
  p_farmer_user_id UUID,
  p_pool_id UUID,
  p_listing_id UUID,
  p_quantity_kg NUMERIC,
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
  v_booking public.pool_bookings;
BEGIN
  IF p_farmer_user_id IS NULL THEN
    RAISE EXCEPTION 'Farmer identity is required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', p_farmer_user_id::text, true);

  -- Older pools use the generic `open` status; normalize them before calling
  -- the current booking RPC, which expects `open_for_joining`.
  UPDATE public.transport_pools
  SET status = 'open_for_joining'
  WHERE pool_id = p_pool_id AND lower(status) = 'open';

  v_booking := public.join_pool_hold(
    p_pool_id, p_listing_id, p_quantity_kg, NULL, NULL,
    COALESCE(p_pickup_label, ''), p_note, p_idempotency_key
  );

  IF v_booking.status = 'pending_payment' THEN
    v_booking := public.confirm_booking_paid(
      v_booking.booking_id,
      'test_gateway:' || v_booking.booking_id::text
    );
  END IF;

  RETURN v_booking;
END;
$$;

-- Permit the one-time status normalization above for pools created before
-- the wizard status names were introduced.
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
  IF old_s = new_s THEN RETURN NEW; END IF;
  IF (old_s = 'draft' AND new_s IN ('awaiting_driver', 'cancelled'))
     OR (old_s = 'awaiting_driver' AND new_s IN ('confirmed', 'rejected', 'cancelled'))
     OR (old_s = 'confirmed' AND new_s IN ('open_for_joining', 'full', 'cancelled'))
     OR (old_s = 'open' AND new_s = 'open_for_joining')
     OR (old_s IN ('open_for_joining', 'open') AND new_s IN ('full', 'in_transit', 'cancelled'))
     OR (old_s = 'full' AND new_s IN ('in_transit', 'open_for_joining', 'cancelled'))
     OR (old_s = 'in_transit' AND new_s IN ('completed', 'cancelled'))
  THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Illegal transport_pools status transition from % to %', OLD.status, NEW.status
    USING ERRCODE = 'check_violation';
END;
$$;

REVOKE ALL ON FUNCTION public.join_pool_test_payment_for_user(UUID, UUID, UUID, NUMERIC, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.join_pool_test_payment_for_user(UUID, UUID, UUID, NUMERIC, TEXT, TEXT, TEXT) TO service_role;
