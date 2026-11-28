# VRP Mathematical Model (`ortools-vrp-v2.0.0`)

- **Capacity Constraint**: `sum_{i in route_k} Q_i <= Capacity_k` for each vehicle `k`.
- **Time Windows & Horizon**: `CumulVar(i) in [tw_start_i, tw_end_i]`, max horizon `max(max_duration_min)`.
- **Pickup-and-Delivery**: `VehicleVar(p_i) == VehicleVar(d_i)` and `CumulVar(p_i) <= CumulVar(d_i)`.
- **Objective**: `min (alpha * Distance + beta * Time + FixedVehicleCost)` via `PATH_CHEAPEST_ARC` + `GUIDED_LOCAL_SEARCH`.
