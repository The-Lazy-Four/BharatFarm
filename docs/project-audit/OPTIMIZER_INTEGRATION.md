# Optimizer Integration (`optimizer/main.py`)

- **Model**: Single-vehicle CVRP/VRPTW using `ortools.constraint_solver.pywrapcp.RoutingModel`.
- **Scope**: Single vehicle (`1` vehicle, `start_index = 0`, `end_index = n - 1`). Multi-vehicle VRP is **not** implemented in Phase 2A.
- **Verification**: `python -m pytest optimizer/test_optimizer.py` could not be executed in this shell (`python` not on PATH).
