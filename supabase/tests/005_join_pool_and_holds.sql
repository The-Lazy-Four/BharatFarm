-- pgTAP tests for Migration 030: Join Pool, Holds, Payment Confirmation, Notifications, RLS
BEGIN;
SELECT plan(6);

SELECT has_table('public', 'pool_bookings', 'pool_bookings table exists');
SELECT has_table('public', 'payment_events', 'payment_events table exists');
SELECT has_table('public', 'pool_booking_events', 'pool_booking_events table exists');
SELECT has_table('public', 'notifications', 'notifications table exists');
SELECT has_function('public', 'join_pool_hold', 'join_pool_hold exists');
SELECT has_function('public', 'confirm_booking_paid', 'confirm_booking_paid exists');

SELECT * FROM finish();
ROLLBACK;
