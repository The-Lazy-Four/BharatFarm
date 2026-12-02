# NODE BACKEND INTEGRATION AUDIT (`server/src/`)

## 1. Mounted Routers (`server/src/routes/index.ts:21-37`)
17 routers mounted under `/api`: `health`, `auth`, `ai`, `push`, `crop-risk`, `climate-risk`, `weather`, `food-security`, `smart-mandi`, `insurance`, `logistics`, `farmer`, `transporter`, `pools`, `sales`, `sahayak/whatsapp`, `sahayak/call`.

## 2. `OptimizerClientService` (`server/src/services/logistics/optimizerClient.service.ts`)
- **Env Var Mismatch**: Reads `process.env.OPTIMIZER_URL || 'http://localhost:8000'` (`3`), whereas `server/src/config/env.ts:32` defines `OPTIMIZER_BASE_URL`.
- **Methods**: `checkHealth()` (3s), `optimizeMultiVehicleVRP()` (10s, 2 attempts, retries even on 4xx), `getModelStatus()` (3s), `predictPrice()` (5s).
- **`UNAVAILABLE` / `UNOPTIMIZED` returned as HTTP 200**:
  - `POST /api/logistics/optimize-vrp` (`logistics.routes.ts:94-97`) returns `{ success: true, data: result }` even when `status === 'UNOPTIMIZED'` or `'INFEASIBLE'`.
  - `GET /api/smart-mandi/models/status` & `POST /api/smart-mandi/predict-price` (`smartMandi.controller.ts:32-50`) return HTTP 200 `ApiResponse.success` even when `status === 'UNAVAILABLE'`.

## 3. Critical Backend Bugs & Disconnected Services
- **`pools.routes.ts:381` typo**: Checks `routePlan.status === 'OPTIMISED'` (British spelling), while `RoadRoutingService` returns `'OPTIMIZED'`, so `costAllocation` is never computed on booking.
- **`pools.routes.ts:56-71` schema mismatch**: Maps DB rows to `{ id, farmerId, crop }` while `FarmerGroupingService.formBulkGroups` expects `{ listingId, farmerUserId, commodity, ... }`.
- **AGMARKNET (`mandiPrice.service.ts`)**: No cron scheduler calls `runScheduledSync()` (admin endpoint only); in-memory `isSyncRunning` lock; `persistSnapshots` returns `SUCCESS` with `persistedCount: 0` when live API fails and falls back to historical records.
- **Open-Meteo (`weatherProvider.ts`)**: No timeout, no cache, falsy-zero bug (`daily[0]?.rainProb || 70`, `precipitation || 42`).
- **Authoritative in-memory state**: `claimsStore` (`claimStore.ts:69`), `CallSessionService.sessions` (`callSession.service.ts:10`), `WhatsAppUserService.memorySessions` (`whatsappUser.service.ts:90`), `SmartMandiMatchingService._notifications` (`smartMandiMatching.service.ts:594`).
- **Unused**: `TransporterService` (`transporter.service.ts`), `createDecisionLog`, `fetchDirections`, `ai.routes.ts` static stubs (`/marketplace-search`, `/marketplace-explain`, `/groupbuying-assist`).
