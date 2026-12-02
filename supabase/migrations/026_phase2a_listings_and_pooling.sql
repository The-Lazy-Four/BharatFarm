-- Migration 026: Phase 2A Farmer Crop Listings & Shared Pooling Extensions
-- Forward-only migration; preserves all historical migrations (001-025).

-- 1. Extend crop_listings with Phase 2A fields
ALTER TABLE public.crop_listings
  ALTER COLUMN farm_id DROP NOT NULL;

ALTER TABLE public.crop_listings
  ADD COLUMN IF NOT EXISTS crop_category TEXT NOT NULL DEFAULT 'Vegetables',
  ADD COLUMN IF NOT EXISTS quantity_unit TEXT NOT NULL DEFAULT 'kg' CHECK (quantity_unit IN ('kg', 'quintal', 'tonne')),
  ADD COLUMN IF NOT EXISTS original_quantity NUMERIC(12, 3),
  ADD COLUMN IF NOT EXISTS harvest_date DATE,
  ADD COLUMN IF NOT EXISTS expected_availability_date DATE,
  ADD COLUMN IF NOT EXISTS pickup_location TEXT,
  ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS preferred_mandi TEXT,
  ADD COLUMN IF NOT EXISTS listing_notes TEXT,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_crop_listings_farmer_idempotency
  ON public.crop_listings(farmer_user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- Expand status check constraint to include Phase 2A lifecycle states
ALTER TABLE public.crop_listings DROP CONSTRAINT IF EXISTS crop_listings_status_check;
ALTER TABLE public.crop_listings
  ADD CONSTRAINT crop_listings_status_check
  CHECK (status IN (
    'DRAFT', 'ACTIVE', 'RESERVED', 'PARTIALLY_ALLOCATED', 'ALLOCATED', 'SOLD', 'CANCELLED',
    'GROUPED', 'BOOKED', 'COMPLETED'
  ));

-- 2. Listing Allocations (tracks per-pool quantity allocations from a crop listing)
CREATE TABLE IF NOT EXISTS public.listing_allocations (
  allocation_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id UUID NOT NULL REFERENCES public.crop_listings(listing_id) ON DELETE RESTRICT,
  pool_id UUID NOT NULL REFERENCES public.transport_pools(pool_id) ON DELETE CASCADE,
  farmer_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  allocated_quantity_kg NUMERIC(12, 2) NOT NULL CHECK (allocated_quantity_kg > 0),
  status TEXT NOT NULL DEFAULT 'ALLOCATED' CHECK (status IN ('ALLOCATED', 'CONFIRMED', 'RELEASED', 'COMPLETED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (listing_id, pool_id)
);

CREATE INDEX IF NOT EXISTS idx_listing_allocations_listing ON public.listing_allocations(listing_id);
CREATE INDEX IF NOT EXISTS idx_listing_allocations_pool ON public.listing_allocations(pool_id);
CREATE INDEX IF NOT EXISTS idx_listing_allocations_farmer ON public.listing_allocations(farmer_user_id);

ALTER TABLE public.listing_allocations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "listing_allocations_farmer_select" ON public.listing_allocations;
CREATE POLICY "listing_allocations_farmer_select"
  ON public.listing_allocations
  FOR SELECT
  TO authenticated
  USING (auth.uid() = farmer_user_id);

DROP POLICY IF EXISTS "listing_allocations_farmer_insert" ON public.listing_allocations;
CREATE POLICY "listing_allocations_farmer_insert"
  ON public.listing_allocations
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = farmer_user_id);

DROP POLICY IF EXISTS "listing_allocations_farmer_update" ON public.listing_allocations;
CREATE POLICY "listing_allocations_farmer_update"
  ON public.listing_allocations
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = farmer_user_id)
  WITH CHECK (auth.uid() = farmer_user_id);
