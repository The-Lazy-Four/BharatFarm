-- ============================================================================
-- BharatFarm pgTAP Database Test Suite
-- Tests: Schema & Migration 019, join/leave_transport_pool RPCs, and RLS.
-- ============================================================================

BEGIN;
SELECT plan(8);

-- 1. Core tables exist
SELECT has_table('public', 'mandi_price_snapshots', 'mandi_price_snapshots table exists');
SELECT has_table('public', 'decision_logs', 'decision_logs table exists');
SELECT has_table('public', 'transport_pools', 'transport_pools table exists');
SELECT has_table('public', 'transport_pool_members', 'transport_pool_members table exists');

-- 2. Pool RPCs exist (including Migration 019 fix)
SELECT has_function('public', 'join_transport_pool', ARRAY['uuid', 'numeric', 'jsonb'], 'join_transport_pool RPC exists');
SELECT has_function('public', 'leave_transport_pool', ARRAY['uuid'], 'leave_transport_pool RPC exists');

-- 3. RLS is enabled on sensitive tables
SELECT ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.decision_logs'::regclass),
  'RLS is enabled on decision_logs'
);
SELECT ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.mandi_price_snapshots'::regclass),
  'RLS is enabled on mandi_price_snapshots'
);

SELECT * FROM finish();
ROLLBACK;
