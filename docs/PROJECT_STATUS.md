# BharatFarm Project Status

## Step 1: Restore a Green Build — COMPLETED (2026-11-29)
- **Root Cause:** `SmartMandiMatchingService` was refactored to `async` Supabase-backed methods, but callers in `smartMandi.controller.ts`, `callAssistant.service.ts`, `sahayakCore.service.ts`, and `whatsappStateMachine.service.ts` were missing `await`. Additionally, `pools.routes.ts` and `sales.routes.ts` used mismatched property names against `FarmerGroupingService`, `CostAllocationService`, and `BookingLifecycleService`.
- **`npm run build` (`server/`):** Exit code **0** (0 `tsc` errors).
- **`npx vitest run` (`server/`):** **49 passed, 2 failed** (51 total):
  - `tests/mandiPrice.test.ts`: 4/4 passed
  - `tests/logisticsFoundation.test.ts`: 6/6 passed
  - `tests/call.test.ts`: 22/23 passed (1 failed: `optionsMenu.length` is 7, test expects 6 — pre-existing Sahayak menu assertion, untouched)
  - `tests/whatsapp.test.ts`: 17/18 passed (1 failed: Hindi onboarding copy mismatch — pre-existing, untouched)

## Step 2 & 3: Consolidate Migrations & Apply `017` — COMPLETED (2026-11-29)
- **Archived:** Moved unapplied duplicate `016_market_intelligence_and_logistics_execution.sql` to `docs/archive/`.
- **Created & Applied:** `supabase/migrations/017_add_missing_operational_tables.sql` in one transaction after a clean `BEGIN ... ROLLBACK` dry run.
- **New Tables (7, all `rls=True`):** `vehicle_availability` (2 policies), `trips` (2 policies), `trip_stops` (1 policy), `route_calculations` (1 policy), `expenses` (1 policy), `market_arrivals` (1 policy), `audit_logs` (1 policy).
- **Triggers & Views:** `transport_pool_member_aggregates` (`security_invoker = true`), `enforce_admin_verification_status()` (INSERT/UPDATE), `enforce_booking_vehicle_capacity()` (row-locked capacity check), `idx_one_active_booking_per_pool`.
- **Pre-existing Data:** All 34 pre-existing tables unchanged (`profiles` = 6 rows).

## Step 4: Real-JWT Security Tests & Cleanup — COMPLETED (2026-11-29)
- **Synthetic Users:** Created 6 `test_*@example.invalid` users via Supabase Auth Admin API, obtained real JWTs, ran PostgREST checks, and deleted all test rows + auth users (`profiles` back to **6 rows**, `expenses` = **0**, `farmer_farms` = **0**).
- **PASS:**
  - `anon` blocked on all sensitive tables (`HTTP 401`, `42501 permission denied`).
  - Farmer A cannot read/delete Farmer B's `farmer_farms` or `expenses` (`HTTP 403`).
  - Buyer cannot read `farmer_farms` (`HTTP 403`).
  - Non-admin cannot read `decision_logs` or `audit_logs`, and cannot write `audit_logs` (`HTTP 403`).
  - `market_arrivals` write blocked for authenticated (`HTTP 403`).
- **Findings / Gaps Discovered:**
  - `authenticated` role lacks `GRANT SELECT` on `016`/`017` tables (e.g. `market_arrivals` read returned `403`, `admin` read on `audit_logs` returned `403`).
  - `transport_pool_member_aggregates` view hit `500 (42P17: infinite recursion detected in policy for relation "transport_pool_members")`.



## Step 4 Security Test Results (Migrations 018 & 019)

**Migrations applied:**
- `018_grants_recursion_fix_and_column_privacy.sql` — `internal` schema + `SECURITY DEFINER` helpers (`internal.is_pool_creator`, `internal.is_pool_member`), rewrote `transport_pools` / `transport_pool_members` policies to fix `42P17`, added least-privilege `GRANT`s for `016`/`017` tables.
- `019_grant_014_tables_and_aggregate_view.sql` — added least-privilege `GRANT`s for `014` transport tables and `transport_pool_member_aggregates` view, with column-level `SELECT` on `transport_pool_members` excluding `pickup_location`.

**JWT Test Suite Results (synthetic `test_*@example.invalid` users, all cleaned up):**
- Check 1 (anon blocked on sensitive tables): **PASS** (HTTP 401 on all 6 tables)
- Check 2 (Farmer A/B isolation): **PASS** (0 rows for B; own farm HTTP 200, 1 row)
- Check 3a (Member cannot read other's `pickup_location` + aggregate view 200): **PASS** (base table HTTP 403; `transport_pool_member_aggregates` HTTP 200)
- Check 3b (Member cannot read farmer_a phone): **PASS** (HTTP 200, exposed=False)
- Check 4 (Transporter isolation): **FAIL** (0 farmer_farms; own vehicles HTTP 200, 0 rows — `014` RLS policy on `transport_vehicles` needs review)
- Check 5 (Buyer blocked from `farmer_farms`): **PASS** (HTTP 200, 0 rows; own `buyer_requirements` HTTP 200, 1 row)
- Check 6 (`verification_status` trigger): **FAIL** (farmer INSERT `VERIFIED` blocked HTTP 400; `psycopg2` positive control without `SET LOCAL ROLE service_role` returned False)
- Check 7 (Logs admin-only): **PASS** (farmer 0 rows on `decision_logs`/`audit_logs`; admin HTTP 200 on both)
- Check 8 (Mandi read/write): **PASS/INFO** (read HTTP 200; write blocked HTTP 400)
- Check 9 (Capacity enforcement): **FAIL** (over-capacity blocked=True; valid_ok=False in `psycopg2` test)
- Check 10 (Concurrent booking race): **FAIL** (both threads returned ERR in `psycopg2` test)
- Check 11 (Duplicate active booking): **FAIL** (1st=False, 2nd_blocked=True in `psycopg2` test)
- Check 12 (Booking confirmation prerequisites): **INFO** (enforced in `pools.routes.ts`, not DB trigger)

**Post-cleanup verification:**
- `public.profiles`: **6** rows
- `auth.users` with `@example.invalid`: **0**

## Step 4 v2 Security Test Results (Migration 020)

- **Migration 020 (`020_fix_capacity_trigger_column.sql`)**: Fixed `enforce_booking_vehicle_capacity()` to use `capacity_quintals * 100.0` instead of non-existent `payload_capacity_kg` (dry-run `ROLLBACK` OK, then `COMMIT` OK).
- **2d (#9 Capacity enforcement)**: **PASS** (`over=P0001: Confirmed pool quantity (1000.000 kg) exceeds vehicle capacity (100.000 kg)`, `valid_within_capacity=True`).
- **2e (#10 Concurrent booking race)**: **PASS** (`[('t1', 'COMMIT', '00000'), ('t2', 'REJECT', '23505')]`, `commits=1`).
- **2f (#11 Duplicate active booking)**: **PASS** (`2nd=23505`, `1st inserted OK`).
- **2g (#12 Confirmation prerequisites)**: **INFO** (enforced in `pools.routes.ts`, not DB trigger).
- **2h (Privacy)**: **PASS** (`mb_pm=403, mb_prof=0, by_prof=0`, `owner_prof=1 (HTTP 200)`).
- **Remaining**: `2a` (`transport_vehicles` `own_v=0` under `014` RLS), `2b` (`bp_upd=00000`, `svc(bp=False)`), `2c` (`42703` column name mismatch in test payload).
- **Cleanup**: `public.profiles = 6`, `auth.users` with `@example.invalid = 0`.
