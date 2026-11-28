from typing import List, Literal, Optional, Tuple
from fastapi import FastAPI
from pydantic import BaseModel, Field
from ortools.constraint_solver import pywrapcp, routing_enums_pb2

app = FastAPI(title="BharatFarm OR-Tools Route Optimizer", version="1.0.0")


class OptimizeRequest(BaseModel):
    distances_km: List[List[Optional[float]]]
    durations_min: List[List[Optional[float]]]
    demands_kg: List[float]
    vehicle_capacity_kg: float = Field(gt=0)
    time_windows_min: Optional[List[Tuple[int, int]]] = None
    service_times_min: Optional[List[int]] = None
    objective: Literal["distance", "time", "cost"] = "distance"
    cost_per_km_inr: float = 15.0


class OptimizeResponse(BaseModel):
    status: Literal["OPTIMIZED", "INFEASIBLE"]
    optimizer: str = "ortools"
    ordered_indices: List[int] = []
    total_distance_km: Optional[float] = None
    total_duration_min: Optional[float] = None
    load_per_stop_kg: List[float] = []
    reason: Optional[str] = None


@app.get("/health")
def health():
    return {"status": "ok", "optimizer": "ortools"}


@app.post("/optimize", response_model=OptimizeResponse)
def optimize(req: OptimizeRequest) -> OptimizeResponse:
    n = len(req.distances_km)
    if n < 2 or len(req.durations_min) != n or len(req.demands_kg) != n:
        return OptimizeResponse(
            status="INFEASIBLE",
            reason="Matrix dimensions and demands_kg length must match and be >= 2.",
        )

    total_demand = sum(req.demands_kg)
    if total_demand > req.vehicle_capacity_kg:
        return OptimizeResponse(
            status="INFEASIBLE",
            reason=f"Total demand ({total_demand} kg) exceeds vehicle capacity ({req.vehicle_capacity_kg} kg).",
        )

    start_index = 0
    end_index = n - 1
    manager = pywrapcp.RoutingIndexManager(n, 1, [start_index], [end_index])
    routing = pywrapcp.RoutingModel(manager)

    # Scale floats to integers for OR-Tools
    def cost_callback(from_idx: int, to_idx: int) -> int:
        i = manager.IndexToNode(from_idx)
        j = manager.IndexToNode(to_idx)
        d_km = req.distances_km[i][j]
        t_min = req.durations_min[i][j]
        if d_km is None or t_min is None:
            return 10**9
        if req.objective == "time":
            return int(round(t_min * 100))
        if req.objective == "cost":
            return int(round(d_km * req.cost_per_km_inr * 100))
        return int(round(d_km * 100))

    transit_cb_idx = routing.RegisterTransitCallback(cost_callback)
    routing.SetArcCostEvaluatorOfAllVehicles(transit_cb_idx)

    # Capacity constraint
    def demand_callback(from_idx: int) -> int:
        node = manager.IndexToNode(from_idx)
        return int(round(req.demands_kg[node] * 100))

    demand_cb_idx = routing.RegisterUnaryTransitCallback(demand_callback)
    routing.AddDimensionWithVehicleCapacity(
        demand_cb_idx,
        0,
        [int(round(req.vehicle_capacity_kg * 100))],
        True,
        "Capacity",
    )

    # Time window constraint
    if req.time_windows_min is not None:
        if len(req.time_windows_min) != n:
            return OptimizeResponse(
                status="INFEASIBLE",
                reason="time_windows_min length must match number of locations.",
            )
        service_times = req.service_times_min or [0] * n

        def time_callback(from_idx: int, to_idx: int) -> int:
            i = manager.IndexToNode(from_idx)
            j = manager.IndexToNode(to_idx)
            t_min = req.durations_min[i][j]
            if t_min is None:
                return 10**7
            return int(round(t_min)) + service_times[i]

        time_cb_idx = routing.RegisterTransitCallback(time_callback)
        routing.AddDimension(time_cb_idx, 10**6, 10**6, False, "Time")
        time_dim = routing.GetDimensionOrDie("Time")
        for node_idx, (tw_start, tw_end) in enumerate(req.time_windows_min):
            if node_idx == start_index:
                idx = routing.Start(0)
            elif node_idx == end_index:
                idx = routing.End(0)
            else:
                idx = manager.NodeToIndex(node_idx)
            if idx >= 0:
                time_dim.CumulVar(idx).SetRange(tw_start, tw_end)

    search_params = pywrapcp.DefaultRoutingSearchParameters()
    search_params.first_solution_strategy = routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
    search_params.local_search_metaheuristic = routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
    search_params.time_limit.seconds = 2

    solution = routing.SolveWithParameters(search_params)
    if not solution:
        return OptimizeResponse(
            status="INFEASIBLE",
            reason="No feasible route satisfies all capacity and time-window constraints.",
        )

    ordered: List[int] = []
    load_per_stop: List[float] = []
    total_dist = 0.0
    total_dur = 0.0
    cum_load = 0.0

    idx = routing.Start(0)
    while not routing.IsEnd(idx):
        node = manager.IndexToNode(idx)
        ordered.append(node)
        cum_load += req.demands_kg[node]
        load_per_stop.append(round(cum_load, 2))
        next_idx = solution.Value(routing.NextVar(idx))
        next_node = manager.IndexToNode(next_idx)
        d = req.distances_km[node][next_node]
        t = req.durations_min[node][next_node]
        if d is None or t is None:
            return OptimizeResponse(
                status="INFEASIBLE",
                reason="Selected route includes an unreachable road segment.",
            )
        total_dist += d
        total_dur += t
        idx = next_idx

    end_node = manager.IndexToNode(idx)
    ordered.append(end_node)
    load_per_stop.append(round(cum_load, 2))

    return OptimizeResponse(
        status="OPTIMIZED",
        optimizer="ortools",
        ordered_indices=ordered,
        total_distance_km=round(total_dist, 2),
        total_duration_min=round(total_dur, 1),
        load_per_stop_kg=load_per_stop,
    )
