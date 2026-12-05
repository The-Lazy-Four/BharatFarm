-- Farmers can discover and join a pool while its driver requests are pending.
-- Driver assignment remains tracked separately on driver_pool_requests.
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
     OR (old_s = 'awaiting_driver' AND new_s IN ('confirmed', 'open_for_joining', 'rejected', 'cancelled'))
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

-- Accepting a request after the pool has opened assigns the driver without
-- closing the pool to new farmer memberships.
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
  IF lower(COALESCE(v_pool.status, '')) NOT IN ('awaiting_driver', 'confirmed', 'open_for_joining', 'open')
     OR v_pool.selected_driver_id IS NOT NULL THEN
    UPDATE public.driver_pool_requests SET status = 'taken', updated_at = now()
    WHERE request_id = p_request_id RETURNING * INTO v_request;
    RETURN v_request;
  END IF;

  IF lower(COALESCE(v_pool.status, '')) IN ('awaiting_driver', 'confirmed') THEN
    UPDATE public.transport_pools SET status = 'open_for_joining', selected_driver_id = v_user_id, updated_at = now()
    WHERE pool_id = v_request.pool_id;
  ELSE
    UPDATE public.transport_pools SET selected_driver_id = v_user_id, updated_at = now()
    WHERE pool_id = v_request.pool_id;
  END IF;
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
