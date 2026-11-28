# Logistics Algorithm Specification

- **Pooled Cost Allocation**: `NetProfitService.allocatePooledTransportCost()` (`server/src/services/netProfit.service.ts`) — deterministic largest-remainder paise allocation across `CONFIRMED` members.
- **Route Optimization**: `optimizer/main.py` — single-vehicle Google OR-Tools `pywrapcp.RoutingModel` (`RoutingIndexManager(n, 1, [0], [n-1])`) with capacity and optional time-window constraints.
- **Teammate Logistics Services**: `farmerGrouping.service.ts`, `marketSelection.service.ts`, `roadRouting.service.ts`, `costAllocation.service.ts`, `bookingLifecycle.service.ts`, `transporter.service.ts` preserved intact.
