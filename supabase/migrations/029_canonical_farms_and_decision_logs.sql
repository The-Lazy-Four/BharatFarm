-- 028_canonical_farms_and_decision_logs.sql
-- Forward migration to:
-- 1) Reconcile decision_logs schema across 016/018 without rewriting applied migrations.
-- 2) Add persistent farms, farm_crops, and farm_harvests tables with RLS and indexes.

-- 1. Reconcile decision_logs
ALTER TABLE IF EXISTS public.decision_logs
  ADD COLUMN IF NOT EXISTS request_id TEXT,
  ADD COLUMN IF NOT EXISTS policy_version TEXT,
  ADD COLUMN IF NOT EXISTS state_snapshot JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS available_actions JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS selected_action JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS transport_cost_inr NUMERIC,
  ADD COLUMN IF NOT EXISTS spoilage_loss_inr NUMERIC,
  ADD COLUMN IF NOT EXISTS delay_minutes INTEGER,
  ADD COLUMN IF NOT EXISTS farmer_net_realization_inr NUMERIC,
  ADD COLUMN IF NOT EXISTS terminal_outcome TEXT;

CREATE INDEX IF NOT EXISTS idx_decision_logs_request_id ON public.decision_logs(request_id);

-- 2. Persistent Farm Registration Tables
CREATE TABLE IF NOT EXISTS public.farms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  farm_name TEXT NOT NULL,
  state TEXT NOT NULL,
  district TEXT NOT NULL,
  block TEXT,
  village TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  boundary_geojson JSONB,
  area_acres NUMERIC(10, 4) NOT NULL CHECK (area_acres > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_user_id, farm_name, district)
);

CREATE INDEX IF NOT EXISTS idx_farms_owner ON public.farms(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_farms_location ON public.farms(state, district, block);

CREATE TABLE IF NOT EXISTS public.farm_crops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_id UUID NOT NULL REFERENCES public.farms(id) ON DELETE CASCADE,
  crop_name TEXT NOT NULL,
  variety TEXT,
  season TEXT NOT NULL CHECK (season IN ('Kharif', 'Rabi', 'Zaid', 'Perennial')),
  sowing_date DATE,
  expected_harvest_date DATE,
  actual_harvest_date DATE,
  cultivated_area NUMERIC(10, 4) NOT NULL CHECK (cultivated_area > 0),
  irrigation_type TEXT,
  cultivation_status TEXT NOT NULL DEFAULT 'planned' CHECK (cultivation_status IN ('planned', 'growing', 'harvested', 'historical')),
  reported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified', 'pending', 'verified', 'rejected'))
);

CREATE INDEX IF NOT EXISTS idx_farm_crops_farm ON public.farm_crops(farm_id);
CREATE INDEX IF NOT EXISTS idx_farm_crops_crop_season ON public.farm_crops(crop_name, season, cultivation_status);

CREATE TABLE IF NOT EXISTS public.farm_harvests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farm_crop_id UUID NOT NULL REFERENCES public.farm_crops(id) ON DELETE CASCADE,
  harvest_date DATE NOT NULL,
  harvested_quantity NUMERIC(12, 4) NOT NULL CHECK (harvested_quantity >= 0),
  quantity_unit TEXT NOT NULL DEFAULT 'quintal' CHECK (quantity_unit IN ('kg', 'quintal', 'tonne')),
  sold_quantity NUMERIC(12, 4) CHECK (sold_quantity >= 0),
  selling_price NUMERIC(12, 2) CHECK (selling_price >= 0),
  selling_market TEXT,
  recorded_cost NUMERIC(12, 2) CHECK (recorded_cost >= 0),
  data_source TEXT NOT NULL DEFAULT 'farmer_reported',
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified', 'pending', 'verified', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_farm_harvests_crop ON public.farm_harvests(farm_crop_id);

-- 3. Row-Level Security
ALTER TABLE public.farms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farm_crops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farm_harvests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS farms_owner_all ON public.farms;
CREATE POLICY farms_owner_all ON public.farms
  FOR ALL USING (auth.uid() = owner_user_id) WITH CHECK (auth.uid() = owner_user_id);

DROP POLICY IF EXISTS farm_crops_owner_all ON public.farm_crops;
CREATE POLICY farm_crops_owner_all ON public.farm_crops
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.farms f WHERE f.id = farm_id AND f.owner_user_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.farms f WHERE f.id = farm_id AND f.owner_user_id = auth.uid())
  );

DROP POLICY IF EXISTS farm_harvests_owner_all ON public.farm_harvests;
CREATE POLICY farm_harvests_owner_all ON public.farm_harvests
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.farm_crops fc
      JOIN public.farms f ON f.id = fc.farm_id
      WHERE fc.id = farm_crop_id AND f.owner_user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.farm_crops fc
      JOIN public.farms f ON f.id = fc.farm_id
      WHERE fc.id = farm_crop_id AND f.owner_user_id = auth.uid()
    )
  );
