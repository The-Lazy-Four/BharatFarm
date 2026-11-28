# Persistence Architecture

- **AGMARKNET Snapshots**: `MandiPriceService.persistSnapshots()` + `MandiPriceService.runScheduledSync()` with in-process concurrency lock (`isSyncRunning`), triggered via `POST /api/smart-mandi/prices/sync` (admin-only).
- **Decision Logs**: `SmartMandiController.compareNetProfit()` inserts into `decision_logs` using `req.user.id` and returns `auditStatus: 'PERSISTED' | 'NOT_PERSISTED'`.
- **Pool Concurrency**: `join_transport_pool` and `leave_transport_pool` RPCs use `FOR UPDATE` row locking on `transport_pools`.
