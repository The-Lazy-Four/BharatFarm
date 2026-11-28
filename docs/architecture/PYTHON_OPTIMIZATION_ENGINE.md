# Python Optimization Engine (`optimizer/main.py`)

- **Framework**: FastAPI `2.0.0` + Google OR-Tools `pywrapcp.RoutingModel`.
- **Endpoints**:
  - `GET /health`: returns `{ status: "ok", optimizer: "ortools", algorithm_version: "ortools-vrp-v2.0.0" }`.
  - `POST /optimize`: backward-compatible single-vehicle route optimizer.
  - `POST /optimize-vrp`: multi-vehicle CVRPTW + Pickup-and-Delivery (`RoutingIndexManager(n, k, depot_index)`).
