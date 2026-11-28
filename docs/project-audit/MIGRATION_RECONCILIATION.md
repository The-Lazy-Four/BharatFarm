# Migration Reconciliation (`016`–`018`)

## Resolution
- `016_market_intelligence_and_logistics_execution.sql` — retained as `016` (creates `mandi_price_snapshots`, `weather_snapshots`, `buyer_orders`, `transport_quotes`, `transport_trips`, `trip_stops`, `route_plans`, `delivery_records`, `sale_records`, `farmer_payouts`, `decision_logs`, and `join_transport_pool` / `leave_transport_pool` RPCs).
- `017_mandi_snapshot_uniqueness.sql` — retained as `017` (alters `mandi_price_snapshots` with `UNIQUE NULLS NOT DISTINCT`).
- `018_create_operational_market_and_lifecycle.sql` — renamed from duplicate `016_create_operational_market_and_lifecycle.sql` via `git mv`.

## Verification Status
- `BLOCKED` for live DB execution (`supabase` CLI and `docker` not installed).
