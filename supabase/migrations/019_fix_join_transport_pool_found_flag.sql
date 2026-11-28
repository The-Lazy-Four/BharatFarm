-- ============================================================================
-- BharatFarm Migration 019: Fix PL/pgSQL FOUND overwrite in join_transport_pool
-- Replaces implicit FOUND check after UPDATE transport_pools with an explicit
-- v_existing_found BOOLEAN captured immediately after SELECT INTO v_existing.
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
  v_existing_found BOOLEAN := false;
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
  WHERE pool_id = p_pool_id AND farmer_user_id = v_user_id
  FOR UPDATE;

  v_existing_found := FOUND;

  IF v_existing_found AND v_existing.membership_status IN ('PENDING', 'CONFIRMED') THEN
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

  IF v_existing_found THEN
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
