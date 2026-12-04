-- pgTAP tests for Migration 029: Security & Correctness Remediation
BEGIN;
SELECT plan(5);

SELECT has_table('public', 'pool_capacity_reservations', 'pool_capacity_reservations table exists');
SELECT ok(
  (SELECT relrowsecurity FROM pg_class WHERE relname = 'pool_capacity_reservations'),
  'RLS is enabled on pool_capacity_reservations'
);
SELECT has_function('public', 'cancel_transport_pool_atomic', 'cancel_transport_pool_atomic exists');
SELECT has_function('public', 'reserve_pool_capacity_atomic', 'reserve_pool_capacity_atomic exists');
SELECT has_function('public', 'create_transport_pool_atomic', 'create_transport_pool_atomic exists');

SELECT * FROM finish();
ROLLBACK;
