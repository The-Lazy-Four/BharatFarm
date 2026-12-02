# FARMER-TO-PAYOUT WORKFLOW AUDIT

**Conclusion:** **A real farmer CANNOT complete the 25-stage workflow today.** Stages 1–8 are partially functional; stages 9–25 are disconnected from the frontend, backed by in-memory Maps, or broken by DB schema mismatches.

| Stage | Workflow Step | Frontend Page | API Endpoint | DB Table | Status |
|---|---|---|---|---|---|
| 1–2 | Registration & Profile | `/register`, `/profile` | `POST /api/auth/register` (`/api/profile` 404s) | `profiles` | PARTIALLY IMPLEMENTED |
| 3–4 | Crop Listing & Harvest Qty | `/marketplace/new` (404s) | `POST /api/farmer/listings` (no UI) | `crop_listings` (`018`) | PARTIALLY IMPLEMENTED |
| 5 | Market Intelligence | `/sih/smart-mandi` | `GET /api/smart-mandi/prices` | `mandi_price_snapshots` | IMPLEMENTED BUT NOT VERIFIED |
| 6 | Price Prediction | **None** | `POST /api/smart-mandi/predict-price` | None (baseline only) | BLOCKED BY DATA / NO UI |
| 7–8 | Net Profit & Market Selection | `NetProfitComparisonPanel` (desktop only) | `POST /api/smart-mandi/net-profit/compare` | None | PARTIALLY IMPLEMENTED |
| 9–11 | Transport Req, Grouping, Pool | `/sih/smart-mandi` (uses in-memory service) | `/api/pools/*` (no UI; field mismatch) | `transport_pools` (`014`) | BROKEN / DISJOINT |
| 12–15 | Transporter, Vehicle, Quote, Booking | **None** | `/api/transporter/*`, `/api/pools/:id/book` | `transport_quotations`, `transport_bookings` | NOT IMPLEMENTED (UI) / BROKEN (`'OPTIMISED'` typo) |
| 16 | Route Optimization | **None** | `POST /api/logistics/optimize-vrp` | `route_plans` / `route_calculations` | IMPLEMENTED BUT NOT VERIFIED (no UI) |
| 17–20 | Confirmation, Pickup, Transit, Delivery | **None** | `POST /api/logistics/bookings/transition` | `trips`, `trip_stops`, `pickup_delivery_records` | NOT IMPLEMENTED (UI) / SCHEMA CONFLICT |
| 21–24 | Actual Sale, Expenses, Cost Alloc, Payout | **None** | `POST /api/sales`, `POST /api/sales/:id/payout` | `sale_records`, `farmer_payouts` (`016` vs `018` conflict) | NOT IMPLEMENTED (UI) / BROKEN (DB) |
| 25 | Decision Outcome Logging | **None** | None (`createDecisionLog` unused) | `decision_logs` (`016` vs `018` conflict) | SCAFFOLD ONLY |
