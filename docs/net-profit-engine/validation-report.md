# Validation Report

Automated Vitest suite (`server/tests/netProfit.test.ts`) validates:
1. Mathematical correctness: gross revenue, net return, kg-to-quintal conversion, percentage & fixed fees, physical loss, break-even price, individual & pooled transport, currency rounding.
2. Data integrity: missing/stale/historical/suspicious prices, commodity/variety/grade mismatches, missing/expired transport quotes, unverified/expired buyer orders, unknown spoilage (`UNAVAILABLE`).
3. Recommendation behaviour: 3+ eligible markets ranked by net return (not modal price), incomplete estimates marked `PROVISIONAL`.
4. Financial invariants: `gross_revenue - total_cost === net_return`, exact sum of pooled allocations to the accepted quote, no negative/invalid quantities.

Run: `npx --workspace=server vitest run tests/netProfit.test.ts`
