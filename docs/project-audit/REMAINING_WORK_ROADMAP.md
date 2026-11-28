# Remaining Work Roadmap

## P0 — Critical Correctness & Security
1. Reconcile duplicate `016_*.sql` migrations and verify `001`–`017` + RLS via `supabase test db`.
2. Connect `SmartMandiMatchingService` to persistent Supabase tables instead of in-memory `Map`s.

## P1 — Core Functional Completion
1. End-to-end browser verification of `SmartMandiPage` + `NetProfitComparisonPanel` with authenticated session.
2. Wire `MandiPriceService.persistSnapshots()` into a scheduled sync job.

## P2 — Intelligence & Optimization
1. Extend `optimizer/main.py` from single-vehicle to multi-vehicle VRP with live OSRM matrix.

## P3 — Advanced AI / RL
1. Collect real `decision_logs` + `sale_records` + `delivery_records` before training any forecasting or RL models.
