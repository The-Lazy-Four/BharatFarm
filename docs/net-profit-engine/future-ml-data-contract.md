# Future ML Data Contract (Not Implemented in Phase 1)

No regression or forecasting models are trained in Phase 1 because verified operational history is not yet accumulated.

## 1. Future Mandi Price Forecasting
Required historical observations:
- `mandi_id`, `commodity`, `variety`, `arrival_date`
- Daily `min_price`, `max_price`, `modal_price`, `unit`
- Missing observation periods & `fetched_at` provenance

## 2. Future Transport-Cost Regression
Required operational observations:
- Route distance (km) and duration (minutes) from OSRM
- Vehicle type and capacity (quintals)
- Accepted `quoted_amount_inr` vs final `actual_cost_inr`
- Verified fuel/toll components and actual payload quantity
- `trip_id` and `route_plan_id`

## 3. Future Spoilage Regression
Required post-harvest observations:
- `commodity`, `variety`, `grade`
- Initial quantity/quality, packaging, storage conditions
- Temperature and humidity exposure (`weather_snapshots`)
- Journey duration, `actual_pickup_qty_quintals`, `actual_delivered_qty_quintals`, `spoilage_qty_quintals`
- Measurement timestamp and method
