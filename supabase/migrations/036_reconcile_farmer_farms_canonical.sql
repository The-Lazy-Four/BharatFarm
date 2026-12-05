-- 036_reconcile_farmer_farms_canonical.sql
-- Forward-only reconciliation from the registration tables (035) into the
-- canonical operational farmer_farms table created in migration 018.
-- The canonical primary key is farm_id (not id), and its area column is
-- total_area_acres (not area_acres).

ALTER TABLE IF EXISTS public.farmer_farms
  ADD COLUMN IF NOT EXISTS block TEXT,
  ADD COLUMN IF NOT EXISTS boundary_geojson JSONB,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Copy compatible farm records while preserving the UUID used by farm_crops.
DO $$
BEGIN
  IF to_regclass('public.farms') IS NOT NULL THEN
    INSERT INTO public.farmer_farms (
      farm_id, farmer_user_id, farm_name, state, district, block, village,
      latitude, longitude, boundary_geojson, total_area_acres, created_at, updated_at
    )
    SELECT
      f.id, f.owner_user_id, f.farm_name, f.state, f.district, f.block, f.village,
      f.latitude, f.longitude, f.boundary_geojson, f.area_acres, f.created_at, f.updated_at
    FROM public.farms f
    WHERE f.latitude IS NOT NULL
      AND f.longitude IS NOT NULL
      AND f.area_acres IS NOT NULL
    ON CONFLICT (farm_id) DO NOTHING;
  END IF;
END $$;

-- Reconcile farm_crops to the canonical table's actual primary-key column.
ALTER TABLE IF EXISTS public.farm_crops
  DROP CONSTRAINT IF EXISTS farm_crops_farm_id_fkey;

ALTER TABLE IF EXISTS public.farm_crops
  ADD CONSTRAINT farm_crops_farm_id_fkey
  FOREIGN KEY (farm_id) REFERENCES public.farmer_farms(farm_id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_farmer_farms_owner ON public.farmer_farms(farmer_user_id);
CREATE INDEX IF NOT EXISTS idx_farmer_farms_location ON public.farmer_farms(state, district, block);
