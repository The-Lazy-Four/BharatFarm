# Data & Decision Logging

- `mandi_price_snapshots`: AGMARKNET observations with `UNIQUE NULLS NOT DISTINCT` (`017`).
- `decision_logs`: Stores `farmer_user_id` (from `req.user.id`), `input_snapshot`, `eligible_markets`, `estimated_net_return_inr`, `data_freshness`, `optimizer_version`, and `actual_outcome` separately to prevent future data leakage.
