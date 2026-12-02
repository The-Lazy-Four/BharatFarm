# DATABASE, RLS, AND PERSISTENCE AUDIT (`supabase/`)

## 1. Migration Replay & Schema Collisions (`001`–`023`)
25 migration files exist, **but a clean `supabase start` / replay fails**:
1. **Duplicate prefixes**: `017_add_missing_operational_tables.sql` & `017_mandi_snapshot_uniqueness.sql`; `019_fix_join_transport_pool_found_flag.sql` & `019_grant_014_tables_and_aggregate_view.sql`.
2. **Forward references (`017` -> `018`)**: `017_add_missing_operational_tables.sql` references `transport_bookings`, `crop_listings`, `farmer_farms`, and `buyer_profiles` before `018_create_operational_market_and_lifecycle.sql` creates them.
3. **Incompatible duplicate tables (`016` vs `017` vs `018`)**: `trip_stops`, `sale_records`, `farmer_payouts`, and `decision_logs` are defined differently in `016` and `017`/`018`. `CREATE TABLE IF NOT EXISTS` skips `018`'s definitions, causing `018` RLS policies (`sale_records_farmer_select` on `farmer_user_id`) and indexes (`idx_decision_logs_type_time`) to fail.
4. **Missing `supabase/config.toml`**: Required by `supabase start` in `.github/workflows/supabase-db-tests.yml`.

## 2. Pool RPCs (`join_transport_pool`, `leave_transport_pool`)
- `019_fix_join_transport_pool_found_flag.sql`: Fixes `016`'s `FOUND` bug by locking `v_existing` `FOR UPDATE` and capturing `v_existing_found := FOUND` immediately. Uses `FOR UPDATE` on `transport_pools` and `app.transport_capacity_mutation = 'on'`.
- `leave_transport_pool` (`016`): Safely checks `IF NOT FOUND` immediately after each `SELECT ... FOR UPDATE`.

## 3. RLS & pgTAP Coverage
- `016` enables RLS on `transport_quotes`, `transport_trips`, `trip_stops`, `route_plans`, `delivery_records`, `sale_records` with **zero policies** (service_role only).
- `021` & `022` harden `enforce_admin_verification_status()` and `protect_transport_verification_fields()` with `service_role` bypass.
- `supabase/tests/001_logistics_rls_and_pool_rpc.sql` (`plan(8)`) only checks table/function existence and `relrowsecurity = true`—it never executes `join_transport_pool`, `leave_transport_pool`, or role-based RLS access/denial tests.
