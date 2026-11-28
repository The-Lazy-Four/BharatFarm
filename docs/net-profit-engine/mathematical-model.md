# Mathematical Model (`net-profit-v1.0.0`)

## Units
- Internal quantity unit: **quintal** (`1 quintal = 100 kg`).
- Currency: **INR** rounded to 2 decimal places (`ROUND_HALF_UP`).

## Equations
- **Saleable Quantity**: `Q_saleable = Q_harvested * (1 - loss_fraction)`
- **Estimated Physical Loss**: `Q_loss = Q_harvested - Q_saleable`
- **Gross Expected Revenue**: `gross_revenue = Q_saleable * expected_price_per_quintal`
- **Total Cost**: `total_cost = transport_share + loading + unloading + packaging + mandi_fees + commission + other_verified_costs`
- **Net Expected Return**: `net_return = gross_revenue - total_cost`
- **Net Return per Harvested Quintal**: `net_return / Q_harvested`
- **Net Return per Saleable Quintal**: `net_return / Q_saleable`
- **Break-even Selling Price**: `total_cost / Q_saleable`
- **Pooling Benefit**: `pooling_benefit = pooled_net_return - individual_net_return` (computed only when both scenarios have valid transport costs).
