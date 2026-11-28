# Shared Cost Allocation

Implemented in `NetProfitService.allocatePooledTransportCost()` (`server/src/services/netProfit.service.ts`) and `CostAllocationService` (`server/src/services/logistics/costAllocation.service.ts`).
Converts accepted quote to integer paise (`round_half_up(T * 100)`), assigns `floor(T_paise * w_i / W)`, and distributes remaining paise by descending fractional remainder with deterministic `farmerId` tie-breaking.
