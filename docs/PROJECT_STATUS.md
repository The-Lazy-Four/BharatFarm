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


