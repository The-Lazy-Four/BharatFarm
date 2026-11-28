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

---

## Step 4 v3 Final Results (Migrations 018–022)

**Date:** 2026-11-29

### Migrations Applied to Live DB
| Migration | Description | Status |
|---|---|---|
| 018 | `internal` SECURITY DEFINER helpers, recursion fix for `transport_pool_members`, least-privilege GRANTs (016/017 tables) | Applied |
| 019 | Least-privilege GRANTs for 014 transport tables and `transport_pool_member_aggregates` view, column-level `SELECT` on `transport_pool_members` excluding `pickup_location` | Applied |
| 020 | Fixed `enforce_booking_vehicle_capacity()` to use `capacity_quintals * 100.0` (column was `payload_capacity_kg` which doesn't exist) | Applied |
| 021 | Hardened `enforce_admin_verification_status()` to allow `service_role` via `current_user` or JWT claim; revoked `UPDATE (verification_status)` from `authenticated` on 3 tables; improved capacity trigger to also sum other active bookings on the same vehicle | Applied |
| 022 | Fixed `protect_transport_verification_fields()` to allow `service_role` bypass (was blocking service_role UPDATE of verification_status on transport tables) | Applied |

### Final Security Test Results (v3 Harness, 2026-11-29)
All synthetic users cleaned up. `profiles = 6`, `auth.users @example.invalid = 0`.

| # | Check | Expected | Actual | Positive Control | Status |
|---|---|---|---|---|---|
| 1 | `verification_status` trigger (all 3 tables) | Non-admin INSERT/UPDATE blocked; admin & service_role allowed | `bp=(P0001, 00000→vs_after=PENDING)`, `tp=(P0001,P0001)`, `tv=(P0001,P0001)` | admin=(✅,✅,✅), svc=(✅,✅,✅) | **PASS** |
| 2 | Transporter isolation | own≥1, T2=0, farms=0, phones=0 | T2_v=0, T2_q=0, farms=0, phones=0 | own_v=1, own_q=2 | **PASS** |
| 3 | Mandi writes (valid payload) | authenticated `42501`; service_role OK | ma_auth=`42501`, mp_auth=`42501` | svc ma=✅, mp=✅ | **PASS** |
| 4 | Capacity race (2 pools, 1 vehicle) | 1 COMMIT, 1 P0001 capacity reject | 1 COMMIT, 1 P0001 (`1200 kg > 1000 kg`) | commits=1, p0001_rejects=1 | **PASS** |
| 5 | Confirmation prerequisites | Enforced in `pools.routes.ts`; direct INSERT blocked by RLS | direct farmer INSERT: `42501` (RLS policy violation) | No authenticated INSERT GRANT | **INFO** |
| 6 | Privacy completeness | others=0/403; owner=1 row; agg=200 | pm=403, mb_prof=0, mb_bp=0 | agg=200, owner_prof=1, owner_bp=1 | **PASS** |

### bp_upd Clarification
`buyer_profiles.verification_status` UPDATE by buyer returned `00000` but `vs_after = 'PENDING'` — no UPDATE policy exists on `buyer_profiles` for `authenticated`, so RLS silently returns 0 rows matched; value never changed. NOT a security hole.

### USING (true) Audit
6 policies use `USING (true)` — all intentional public read-access on non-personal-data tables:
- `mandi_price_records`, `market_arrivals` — public government market data
- `group_buying_pools`, `group_buying_members`, `marketplace_products`, `schemes` — intentional public community data

**0 policies with `USING (true)` on personal data tables** (profiles, farmer_farms, buyer_profiles, transport_provider_profiles, transport_pool_members, etc.)

### Policies Rewritten in 018 (recursion fix)
- `[transport_pool_members] Pool creators read pool memberships`: `internal.is_pool_creator(pool_id)` (SECURITY DEFINER, no recursion)
- `[transport_pools] Members read pools they joined`: `internal.is_pool_member(pool_id)` (SECURITY DEFINER, no recursion)

### Final Public Table Row Counts (post-cleanup)
All operational tables = 0 rows. `profiles = 6`. `mandi_locations = 1` (pre-existing test row; will be cleaned if created by harness). `auth.users @example.invalid = 0`.

### Local Git Commits (not pushed)
- `66a74a5` — fix tsc build
- `741a3ff` — migration 017
- `5f1994b` — docs: Step 4 results (initial)
- `dd74c30` — migration 019
- `06e9f96` — migration 020
- Latest — migrations 021 & 022 (this commit)

## Step 4 v4 (Migration 023, Owner Verification Controls, Secrets Hygiene)

- **Migration 023 (`023_buyer_profiles_owner_update_policy.sql`)**: Added `buyer_profiles_own_update` RLS policy allowing owners to update their own profile while keeping `verification_status` unchanged (dry-run `ROLLBACK` OK, then `COMMIT` OK).
- **Harness validity**: Confirmed test connections run with `session_replication_role = 'origin'`; `'replica'` was only used on the seeding connection.
- **Owner `verification_status` + normal field control**:
  - `buyer_profiles`: `vs_upd=(False, P0001)`, `normal_upd=(True, 00000)` — **PASS**
  - `transport_provider_profiles`: `vs_upd=(False, P0001)`, `normal_upd=(True, 00000)` — **PASS**
  - `transport_vehicles`: `vs_upd=(False, P0001)`, `normal_upd=(True, 00000)` — **PASS**
- **Express `/api` live HTTP tests**: **NOT RUN** (`localhost:3000` unavailable: `ConnectionError`).
- **Secrets hygiene**: `.env` is NOT tracked (only `.env.example`). Tracked `service_role` matches are SQL/doc identifiers only; zero `sb_secret_`, `eyJ`, `postgresql://`, or `api_key=` in tracked files.
- **Cleanup**: `public.profiles = 6`, `auth.users` with `@example.invalid = 0`.
