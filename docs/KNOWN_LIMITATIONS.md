# Known Limitations

**Date:** 2026-12-05

1. **External Data Access:** Live AGMARKNET (`DATA_GOV_API_KEY`) and WBDCS AgriStack (`WBDCS_API_TOKEN`) require external credentials; without them, ingestion returns `BLOCKED_BY_ACCESS`.
2. **Untrained ML Models:** `transport_cost_regression` and `spoilage_risk_model` remain `BLOCKED_BY_DATA` until real operational records accumulate.
3. **RL Policy:** Simulation-trained only (`EXPERIMENTAL_SIMULATION_MODEL`); not validated on real-world sequential farmer outcomes.
4. **Routing Matrix:** Without `OSRM_BASE_URL`, `optimizer/routing_matrix.py` falls back to straight-line Haversine approximation and explicitly marks `is_approximate=True`.
5. **Regional Demand:** `crop_market_risk` does not invent regional demand data when unavailable; nearby cultivation area alone does not establish oversupply.
