# BharatFarm — Complete Technical Audit

**Audit Type**: Evidence-based, read-only repository, logistics, intelligence, database, ML & integration audit.

## 1. Executive Summary
BharatFarm is a TypeScript monorepo (`shared`, `client`, `server`) with a React 18 + Vite PWA frontend, Express 4 backend, Supabase PostgreSQL schema (`001`–`017`), and a newly added Python FastAPI + OR-Tools `optimizer/` service.
- **What genuinely works**: Monorepo builds (`shared`, `client`, `server`), AGMARKNET price ingestion + normalization + staleness classification (`mandiPrice.service.ts`), deterministic decimal-safe Net Profit Engine (`netProfit.service.ts`), and unit tests (`netProfit.test.ts`, `mandiPrice.test.ts`, `logisticsFoundation.test.ts`, client Vitest suite).
- **Critical conflicts & gaps**:
  1. **Duplicate Migration 016**: Both `016_create_operational_market_and_lifecycle.sql` (teammate) and `016_market_intelligence_and_logistics_execution.sql` (Phase 1) exist in `supabase/migrations/`.
  2. **No live Supabase / Docker verification**: `supabase` CLI and `docker` are not installed; migrations `014`–`017` and RLS policies have not been executed against a live DB.
  3. **In-memory vs DB split**: `SmartMandiMatchingService` still uses in-memory `Map`s and demo fixtures, while `pools.routes.ts` / `transporter.routes.ts` / `sales.routes.ts` target Supabase tables.
  4. **Optimizer service**: `optimizer/main.py` implements single-vehicle OR-Tools CVRPTW, not multi-vehicle VRP, and requires a running Python FastAPI server.
  5. **No trained ML/RL**: Zero trained ML/RL models exist in the repository; all current intelligence is deterministic, rule-based, or LLM API calls.

## 2. Architecture Diagram
```mermaid
flowchart LR
  UI["React 18 + Vite PWA (client/)"] --> API["Express 4 API (server/)"]
  API --> NP["NetProfitService (Decimal.js)"]
  API --> MP["MandiPriceService (AGMARKNET)"]
  API --> LOG["Logistics Services (server/src/services/logistics/)"]
  LOG --> OPT["Python FastAPI + OR-Tools (optimizer/main.py)"]
  API --> DB["Supabase PostgreSQL (migrations 001-017)"]
  MP --> AG["data.gov.in / AGMARKNET"]
  API --> OM["Open-Meteo Weather"]
```

## 3. Master Implementation Status Matrix
| Module | Feature | Actual Implementation | Status | Evidence | Missing Work | Priority |
|---|---|---|---|---|---|---|
| Market Intelligence | AGMARKNET Ingestion | `MandiPriceService` + `persistSnapshots()` | IMPLEMENTED BUT NOT VERIFIED | `server/src/services/mandiPrice.service.ts`, `mandiPrice.test.ts` (4/4) | Live DB upsert verification | P0 |
| Net Profit Engine | Deterministic Math & Paise Pooling | `NetProfitService` + `Decimal.js` | COMPLETE AND VERIFIED (unit) | `server/src/services/netProfit.service.ts`, `netProfit.test.ts` (5/5) | Live DB `decision_logs` verification | P0 |
| Smart Mandi UI | Net Profit Comparison | `NetProfitComparisonPanel` in `SmartMandiPage` | IMPLEMENTED BUT NOT VERIFIED | `client/src/modules/sih/smart-mandi/components/NetProfitComparisonPanel.tsx` | Live E2E browser test with auth | P1 |
| Logistics | Pool Join/Leave Concurrency | `join_transport_pool` RPC in `016` | IMPLEMENTED BUT NOT VERIFIED | `supabase/migrations/016_market_intelligence_and_logistics_execution.sql` | `supabase test db` / pgTAP | P0 |
| Logistics | Route Optimization | `optimizer/main.py` (single-vehicle OR-Tools) | PARTIALLY IMPLEMENTED | `optimizer/main.py`, `roadRouting.service.ts` | Multi-vehicle VRP & live OSRM | P2 |
| AI / ML | Price / Spoilage / RL | None | NOT IMPLEMENTED | No `.pkl`/`.onnx`/training scripts | Operational dataset collection | P3 |

## 4. Recommended Next Implementation Phase
Resolve the **Migration 016 numbering conflict**, run `supabase start` + `supabase test db` in a Docker-enabled environment to verify `001`–`017` and RLS, and connect `SmartMandiMatchingService` to persistent Supabase tables.
