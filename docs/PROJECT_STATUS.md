# BharatFarm Project Status

## Step 1: Restore a Green Build — COMPLETED (2026-11-29)
- **Root Cause:** `SmartMandiMatchingService` was refactored to `async` Supabase-backed methods, but callers in `smartMandi.controller.ts`, `callAssistant.service.ts`, `sahayakCore.service.ts`, and `whatsappStateMachine.service.ts` were missing `await`. Additionally, `pools.routes.ts` and `sales.routes.ts` used mismatched property names against `FarmerGroupingService`, `CostAllocationService`, and `BookingLifecycleService`.
- **`npm run build` (`server/`):** Exit code **0** (0 `tsc` errors).
- **`npx vitest run` (`server/`):** **49 passed, 2 failed** (51 total):
  - `tests/mandiPrice.test.ts`: 4/4 passed
  - `tests/logisticsFoundation.test.ts`: 6/6 passed
  - `tests/call.test.ts`: 22/23 passed (1 failed: `optionsMenu.length` is 7, test expects 6 — pre-existing Sahayak menu assertion, untouched)
  - `tests/whatsapp.test.ts`: 17/18 passed (1 failed: Hindi onboarding copy mismatch — pre-existing, untouched)
