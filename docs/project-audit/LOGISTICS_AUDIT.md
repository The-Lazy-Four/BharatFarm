# Logistics System Audit

## Overview
Teammate commit `3649b37` added:
- Routes: `farmer.routes.ts`, `logistics.routes.ts`, `pools.routes.ts`, `sales.routes.ts`, `transporter.routes.ts`
- Services: `bookingLifecycle.service.ts`, `costAllocation.service.ts`, `farmerGrouping.service.ts`, `marketSelection.service.ts`, `roadRouting.service.ts`, `transporter.service.ts`
- Python Optimizer: `optimizer/main.py` (FastAPI + OR-Tools `pywrapcp.RoutingModel`)
- Tests: `server/tests/logisticsFoundation.test.ts` (6/6 passing)

## Key Findings
1. **Route Optimization**: `optimizer/main.py` solves a **single-vehicle** (`1` vehicle) capacitated routing problem with optional time windows (`RoutingIndexManager(n, 1, [0], [n-1])`). It does **not** yet solve multi-vehicle VRP.
2. **Pool Concurrency**: Atomic `join_transport_pool` / `leave_transport_pool` RPCs exist in `016_market_intelligence_and_logistics_execution.sql` using `FOR UPDATE` row locks.
3. **Legacy Demo Store**: `SmartMandiMatchingService` still retains in-memory `Map`s for `createRequirement` / `seedDemoFixtures`.
