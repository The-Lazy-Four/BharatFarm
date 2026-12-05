-- 036_reconcile_farmer_farms_canonical.sql
-- Forward-only migration to reconcile public.farms (035) into the canonical operational public.farmer_farms (018).
-- Preserves existing farmer_farms IDs, crop_listings references, and farmer ownership.

ALTER TABLE IF EXISTS public.farmer_farms
  ADD COLUMN IF NOT EXISTS block TEXT,
  ADD COLUMN IF NOT EXISTS boundary_geojson JSONB,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Migrate any rows from public.farms into public.farmer_farms if not already present (preserving IDs)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'farms') THEN
    INSERT INTO public.farmer_farms (
      id, farmer_user_id, farm_name, state, district, block, village,
      latitude, longitude, boundary_geojson, area_acres, created_at, updated_at
    )
    SELECT
      f.id, f.owner_user_id, f.farm_name, f.state, f.district, f.block, f.village,
      f.latitude, f.longitude, f.boundary_geojson, f.area_acres, f.created_at, f.updated_at
    FROM public.farms f
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;

-- Reconcile farm_crops foreign key to reference canonical public.farmer_farms(id)
ALTER TABLE IF EXISTS public.farm_crops
  DROP CONSTRAINT IF EXISTS farm_crops_farm_id_fkey;

ALTER TABLE IF EXISTS public.farm_crops
  ADD CONSTRAINT farm_crops_farm_id_fkey
  FOREIGN KEY (farm_id) REFERENCES public.farmer_farms(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_farmer_farms_owner ON public.farmer_farms(farmer_user_id);
CREATE INDEX IF NOT EXISTS idx_farmer_farms_location ON public.farmer_farms(state, district, block);
