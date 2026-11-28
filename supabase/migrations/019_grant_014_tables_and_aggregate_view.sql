-- Migration 019: Least-privilege GRANTs for 014 transport tables & aggregate view
-- Preserves column privacy on transport_pool_members.pickup_location (excluded from authenticated SELECT).
BEGIN;

GRANT SELECT ON public.transport_pool_member_aggregates TO authenticated;

GRANT SELECT, INSERT, UPDATE ON public.transport_provider_profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.transport_vehicles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.transport_drivers TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.transport_pools TO authenticated;

-- Column-level SELECT on transport_pool_members: exclude pickup_location so members cannot read others' addresses/coords
GRANT SELECT (
  member_id,
  pool_id,
  farmer_user_id,
  quantity_quintals,
  membership_status,
  created_at,
  updated_at
) ON public.transport_pool_members TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.transport_pool_members TO authenticated;

GRANT ALL ON public.transport_provider_profiles,
  public.transport_vehicles,
  public.transport_drivers,
  public.transport_pools,
  public.transport_pool_members,
  public.transport_pool_member_aggregates TO service_role;

COMMIT;
