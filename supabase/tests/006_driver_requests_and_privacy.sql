-- pgTAP tests for Migration 032: pool_public_summary, driver_profiles, driver_pool_requests, respond_driver_request
BEGIN;
SELECT plan(4);

SELECT has_view('public', 'pool_public_summary', 'pool_public_summary view exists');
SELECT has_table('public', 'driver_profiles', 'driver_profiles table exists');
SELECT has_table('public', 'driver_pool_requests', 'driver_pool_requests table exists');
SELECT has_function('public', 'respond_driver_request', 'respond_driver_request exists');

SELECT * FROM finish();
ROLLBACK;
