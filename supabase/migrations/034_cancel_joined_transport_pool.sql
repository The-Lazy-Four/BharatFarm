-- Allow a pool creator to cancel a pool after farmers have joined.
-- All booking and capacity changes happen in one transaction. Paid bookings
-- are marked for refund review; this migration does not issue payments.
CREATE OR REPLACE FUNCTION public.cancel_transport_pool_atomic(
  p_pool_id UUID,
  p_user_id UUID
)
RETURNS public.transport_pools
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pool public.transport_pools;
  v_booking RECORD;
  v_alloc RECORD;
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_pool
  FROM public.transport_pools
  WHERE pool_id = p_pool_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pool not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_pool.creator_user_id <> p_user_id THEN
    RAISE EXCEPTION 'Only the pool creator can cancel this pool' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF lower(COALESCE(v_pool.status, '')) IN ('completed', 'in_transit') THEN
    RAISE EXCEPTION 'A pool that is completed or in transit cannot be cancelled' USING ERRCODE = 'check_violation';
  END IF;

  -- Release each active booking exactly once. Paid bookings are kept visible
  -- for refund follow-up instead of pretending that a refund was sent.
  FOR v_booking IN
    SELECT booking_id, farmer_user_id, listing_id, quantity_kg, status, restored_at
    FROM public.pool_bookings
    WHERE pool_id = p_pool_id
      AND status IN ('pending_payment', 'confirmed')
    FOR UPDATE
  LOOP
    UPDATE public.pool_bookings
    SET status = 'cancelled',
        refund_required = (paid_at IS NOT NULL),
        restored_at = COALESCE(v_booking.restored_at, now()),
        updated_at = now()
    WHERE booking_id = v_booking.booking_id;

    IF v_booking.restored_at IS NULL THEN
      UPDATE public.crop_listings
      SET remaining_quantity_kg = COALESCE(remaining_quantity_kg, 0) + v_booking.quantity_kg,
          updated_at = now()
      WHERE listing_id = v_booking.listing_id;
    END IF;

    INSERT INTO public.pool_booking_events
      (booking_id, actor_user_id, action, quantity_kg, previous_status, new_status)
    VALUES
      (v_booking.booking_id, p_user_id, 'POOL_CANCELLED', v_booking.quantity_kg, v_booking.status, 'cancelled');
  END LOOP;

  UPDATE public.transport_pool_members
  SET membership_status = 'CANCELLED', updated_at = now()
  WHERE pool_id = p_pool_id AND membership_status IN ('PENDING', 'CONFIRMED');

  -- Older pool creation flow reserves listings through listing_allocations.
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
    SET status = 'RELEASED', updated_at = now()
    WHERE allocation_id = v_alloc.allocation_id;
  END LOOP;

  UPDATE public.transport_pools
  SET status = 'CANCELLED', updated_at = now()
  WHERE pool_id = p_pool_id
  RETURNING * INTO v_pool;

  RETURN v_pool;
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_transport_pool_atomic(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_transport_pool_atomic(UUID, UUID) TO service_role;

-- Retire the earlier auth.uid()-based overload so server calls cannot fall
-- back to cancellation that leaves joined bookings active.
REVOKE ALL ON FUNCTION public.cancel_transport_pool_atomic(UUID) FROM PUBLIC, anon, authenticated;
