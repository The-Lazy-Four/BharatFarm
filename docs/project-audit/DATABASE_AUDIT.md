# Database Audit

## Critical Finding: Migration 016 Conflict
Two files share prefix `016`:
1. `supabase/migrations/016_create_operational_market_and_lifecycle.sql` (teammate)
2. `supabase/migrations/016_market_intelligence_and_logistics_execution.sql` (Phase 1)

Before running `supabase migration up`, one must be renumbered (e.g. `018_...`) and overlapping tables reconciled.

## Uniqueness & RLS
- `017_mandi_snapshot_uniqueness.sql` uses `UNIQUE NULLS NOT DISTINCT (state, district, market, commodity, variety, grade, arrival_date, source)` (PostgreSQL 15+).
- `014_create_transport_logistics_foundation.sql` enforces `protect_transport_pool_capacity()` via `app.transport_capacity_mutation = 'on'`.
- **Verification Status**: `BLOCKED` — `supabase` CLI and `docker` are not installed in this environment.
