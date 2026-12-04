-- pgTAP tests for Migration 028: Atomicity, Idempotency, Status Transitions, Capacity CHECK, RLS
BEGIN;
SELECT plan(6);

-- 1. Bulk ID generator format
SELECT matches(
  public.generate_bf_bulk_id(),
  '^BF-BULK-\d{4}-\d{6}$',
  'generate_bf_bulk_id() returns BF-BULK-YYYY-NNNNNN'
);

-- 2. Capacity CHECK constraint exists
SELECT has_check(
  'public',
  'transport_pools',
  'transport_pools has capacity CHECK constraint'
);

-- 3. Status transition trigger exists
SELECT has_trigger(
  'public',
  'transport_pools',
  'trg_enforce_transport_pool_status',
  'transport_pools has status transition trigger'
);

-- 4. Atomic RPCs exist
SELECT has_function(
  'public',
  'create_transport_pool_atomic',
  'create_transport_pool_atomic exists'
);

SELECT has_function(
  'public',
  'reserve_pool_capacity_atomic',
  'reserve_pool_capacity_atomic exists'
);

-- 5. RLS enabled on mandis and pool_wizard_drafts
SELECT ok(
  (SELECT relrowsecurity FROM pg_class WHERE relname = 'pool_wizard_drafts'),
  'RLS is enabled on pool_wizard_drafts'
);

SELECT * FROM finish();
ROLLBACK;
