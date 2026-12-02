# SECURITY AND PRODUCTION READINESS

**Verdict: NOT PRODUCTION-READY (Local-Development / Partial-CI Only).**

## Security Findings

| Severity | Finding | Location |
|---|---|---|
| **P0** | Python FastAPI optimizer has **zero authentication** or internal-service token check | `optimizer/main.py` |
| **P0** | Clean DB migration replay fails (`017`/`019` duplicates, `017`->`018` forward refs, `016`/`018` `sale_records` & `decision_logs` collisions) | `supabase/migrations/016`–`019` |
| **P1** | `016` enables RLS on `transport_quotes`, `transport_trips`, `trip_stops`, `route_plans`, `delivery_records`, `sale_records` with **zero policies** | `supabase/migrations/016_*.sql` |
| **P1** | `logistics.routes.ts` has `authenticateToken` but **no ownership, tenant, or role checks** | `server/src/routes/logistics.routes.ts` |
| **P1** | `transporter.routes.ts` queries Supabase directly without verification checks (`TransporterService` unused) | `server/src/routes/transporter.routes.ts` |
| **P2** | `UNAVAILABLE` / `UNOPTIMIZED` optimizer responses returned as HTTP 200 `success: true` | `logistics.routes.ts:94-97`, `smartMandi.controller.ts:32-50` |
| **P2** | `auth.routes.ts` / `auth.middleware.ts` allow `mock-user-123` when `USE_MOCK_DATA=true` | `server/src/middleware/auth.middleware.ts` |

## Deployment Readiness
- `npm run build` passes (`shared`, `client`, `server`).
- `optimizer/Dockerfile:7` is **broken** (omits `COPY ml/ ./ml/`).
- `supabase/config.toml` is **missing**.
