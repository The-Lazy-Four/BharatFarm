# Market Selection Model

Implemented in `NetProfitService.compareMarkets()` (`server/src/services/netProfit.service.ts`).
Ranks eligible markets by `netReturnInr` descending (`m* = argmax N_{i,m}`), preferring verified open `buyer_orders` over live AGMARKNET `modalPrice`, and excluding stale, historical, suspicious, or mismatched records.
