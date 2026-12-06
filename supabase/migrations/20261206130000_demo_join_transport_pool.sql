-- Support the demo join flow on the existing transport_pool_members schema.
-- This creates a pool membership and consumes crop quantity without creating
-- bookings, payment events, or payment amounts.
CREATE OR REPLACE FUNCTION public.join_transport_pool_for_user(
  p_farmer_user_id UUID,
  p_pool_id UUID,
  p_listing_id UUID,
  p_quantity_kg NUMERIC,
  p_pickup_label TEXT,
  p_note TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_listing public.crop_listings;
  v_pool public.transport_pools;
  v_member public.transport_pool_members;
  v_quantity_quintals NUMERIC;
BEGIN
  IF p_farmer_user_id IS NULL THEN
    RAISE EXCEPTION 'Farmer identity is required' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_quantity_kg IS NULL OR p_quantity_kg <= 0 THEN
    RAISE EXCEPTION 'Quantity must be greater than zero' USING ERRCODE = 'check_violation';
  END IF;

  PERFORM set_config('request.jwt.claim.sub', p_farmer_user_id::text, true);
  v_quantity_quintals := p_quantity_kg / 100;

  SELECT * INTO v_pool FROM public.transport_pools
  WHERE pool_id = p_pool_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transport pool not found' USING ERRCODE = 'no_data_found';
  END IF;

  SELECT * INTO v_member FROM public.transport_pool_members
  WHERE pool_id = p_pool_id AND farmer_user_id = p_farmer_user_id LIMIT 1;
  IF FOUND THEN
    IF v_member.quantity_quintals = v_quantity_quintals THEN
      RETURN to_jsonb(v_member) || jsonb_build_object('quantity_kg', p_quantity_kg);
    END IF;
    RAISE EXCEPTION 'Farmer already has a membership for this transport pool' USING ERRCODE = 'unique_violation';
  END IF;

  SELECT * INTO v_listing FROM public.crop_listings
  WHERE listing_id = p_listing_id AND farmer_user_id = p_farmer_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Crop listing not found or not owned by farmer' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF upper(COALESCE(v_listing.status, '')) NOT IN ('ACTIVE', 'GROUPED') THEN
    RAISE EXCEPTION 'Crop listing is not available to join' USING ERRCODE = 'check_violation';
  END IF;
  IF lower(COALESCE(v_listing.commodity, '')) <> lower(COALESCE(v_pool.commodity, '')) THEN
    RAISE EXCEPTION 'Crop listing does not match this transport pool' USING ERRCODE = 'check_violation';
  END IF;
  IF COALESCE(v_listing.remaining_quantity_kg, 0) < p_quantity_kg THEN
    RAISE EXCEPTION 'Requested quantity exceeds listing availability' USING ERRCODE = 'check_violation';
  END IF;

  PERFORM public.join_transport_pool(
    p_pool_id,
    v_quantity_quintals,
    jsonb_build_object('pickup_label', COALESCE(p_pickup_label, 'Farm pickup'), 'note', p_note)
  );

  UPDATE public.crop_listings
  SET remaining_quantity_kg = remaining_quantity_kg - p_quantity_kg,
      status = CASE WHEN remaining_quantity_kg - p_quantity_kg <= 0 THEN 'GROUPED' ELSE status END,
      updated_at = now()
  WHERE listing_id = p_listing_id;

  SELECT * INTO v_member FROM public.transport_pool_members
  WHERE pool_id = p_pool_id AND farmer_user_id = p_farmer_user_id LIMIT 1;
  RETURN to_jsonb(v_member) || jsonb_build_object('quantity_kg', p_quantity_kg);
END;
$$;

REVOKE ALL ON FUNCTION public.join_transport_pool_for_user(UUID, UUID, UUID, NUMERIC, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.join_transport_pool_for_user(UUID, UUID, UUID, NUMERIC, TEXT, TEXT)
  TO service_role;

NOTIFY pgrst, 'reload schema';
