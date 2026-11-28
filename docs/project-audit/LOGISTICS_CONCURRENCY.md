# Logistics Concurrency & Atomic Capacity

## Bug Fixed in Migration `019_fix_join_transport_pool_found_flag.sql`
- In `016`, `join_transport_pool` checked `IF FOUND` after `UPDATE public.transport_pools`, which overwrote `FOUND` from `SELECT * INTO v_existing FROM public.transport_pool_members`.
- `019` captures `v_existing_found := FOUND` immediately after `SELECT ... FOR UPDATE` on `transport_pool_members`, and uses `IF v_existing_found THEN ... ELSE INSERT ...` so new members are properly inserted.

## Invariants
- `transport_pools` row is locked with `FOR UPDATE` before capacity check.
- `confirmed_reserved_quantity <= total_required_capacity` (`available_capacity >= 0`).
- **Verification**: `BLOCKED` for live DB concurrency execution (`supabase` CLI / `docker` unavailable).
