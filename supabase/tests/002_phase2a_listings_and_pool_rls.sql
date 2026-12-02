BEGIN;
SELECT plan(6);

-- 1. Verify listing_allocations table exists
SELECT has_table('public', 'listing_allocations', 'listing_allocations table should exist');

-- 2. Verify RLS is enabled on crop_listings and listing_allocations
SELECT is(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.crop_listings'::regclass),
  true,
  'RLS must be enabled on public.crop_listings'
);

SELECT is(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.listing_allocations'::regclass),
  true,
  'RLS must be enabled on public.listing_allocations'
);

-- 3. Verify Phase 2A columns on crop_listings
SELECT has_column('public', 'crop_listings', 'quantity_unit', 'crop_listings should have quantity_unit');
SELECT has_column('public', 'crop_listings', 'preferred_mandi', 'crop_listings should have preferred_mandi');
SELECT has_column('public', 'crop_listings', 'idempotency_key', 'crop_listings should have idempotency_key');

SELECT * FROM finish();
ROLLBACK;
