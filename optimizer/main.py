import hmac
import logging
import os
import time
import uuid
from typing import List, Literal, Optional, Tuple
from fastapi import Depends, FastAPI, Header, HTTPException, Request, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from ortools.constraint_solver import pywrapcp, routing_enums_pb2
from ml.data_quality import validate_market_observations, DataQualityReport
from ml.model_registry import DEFAULT_MODEL_REGISTRY
from ml.price_forecasting import PriceForecastRequest, PriceForecastResponse, forecast_price_baseline
from crop_market_risk.router import router as crop_market_risk_router
from rl.inference import (
    ARTIFACTS_DIR,
    MarketRecommendationRequest,
    MarketRecommendationResponse,
    recommend_market,
)

logging.basicConfig(
    level=os.environ.get("LOG_LEVEL", "INFO"),
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
logger = logging.getLogger("bharatfarm.optimizer")

app = FastAPI(title="BharatFarm OR-Tools Route Optimizer", version="2.0.0")
ALGORITHM_VERSION = "ortools-vrp-v2.0.0"
MAX_VRP_NODES = 100
MAX_VALIDATE_RECORDS = 5000


@app.middleware("http")
async def request_id_middleware(request: Request, call_next):
    request_id = request.headers.get("x-request-id") or str(uuid.uuid4())
    t0 = time.perf_counter()
    try:
        response = await call_next(request)
    except Exception as exc:
        logger.exception("Unhandled error request_id=%s path=%s", request_id, request.url.path)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"detail": "Internal optimizer error", "request_id": request_id},
            headers={"X-Request-ID": request_id},
        )
    elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
    response.headers["X-Request-ID"] = request_id
    logger.info("%s %s status=%s duration_ms=%s request_id=%s", request.method, request.url.path, response.status_code, elapsed_ms, request_id)
    return response


def verify_internal_token(x_internal_token: Optional[str] = Header(default=None)):
    expected = os.environ.get("OPTIMIZER_INTERNAL_TOKEN", "").strip()
    is_prod = os.environ.get("ENVIRONMENT", "").lower() == "production" or os.environ.get("NODE_ENV", "").lower() == "production"
    if not expected:
        if is_prod:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="OPTIMIZER_INTERNAL_TOKEN must be configured in production.",
            )
        return
    if not x_internal_token or not hmac.compare_digest(x_internal_token, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing internal service token",
        )


app.include_router(crop_market_risk_router, dependencies=[Depends(verify_internal_token)])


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


class VehicleSpec(BaseModel):
    vehicle_id: str
    capacity_kg: float = Field(gt=0)
    fixed_cost_inr: float = 0.0
    cost_per_km_inr: float = 15.0
    max_duration_min: int = 720


class MultiVehicleVRPRequest(BaseModel):
    request_id: Optional[str] = None
    distances_km: List[List[Optional[float]]]
    durations_min: List[List[Optional[float]]]
    demands_kg: List[float]
    vehicles: List[VehicleSpec] = Field(min_length=1)
    depot_index: int = 0
    pickup_delivery_pairs: Optional[List[Tuple[int, int]]] = None
    time_windows_min: Optional[List[Tuple[int, int]]] = None
    alpha_distance: float = 1.0
    beta_time: float = 0.2
    time_limit_sec: int = 5


class VehicleRoute(BaseModel):
    vehicle_id: str
    ordered_indices: List[int]
    total_distance_km: float
    total_duration_min: float
    total_load_kg: float
    capacity_utilization_pct: float


class MultiVehicleVRPResponse(BaseModel):
    request_id: str
    algorithm_version: str = ALGORITHM_VERSION
    status: Literal["OPTIMIZED", "INFEASIBLE"]
    objective_value: Optional[float] = None
    runtime_ms: float
    routes: List[VehicleRoute] = []
    unserved_nodes: List[int] = []
    warnings: List[str] = []
    reason: Optional[str] = None


@app.get("/health")
def health():
    return {"status": "ok", "optimizer": "ortools", "algorithm_version": ALGORITHM_VERSION}


@app.get("/models/status", dependencies=[Depends(verify_internal_token)])
def models_status():
    base = {k: v.model_dump() for k, v in DEFAULT_MODEL_REGISTRY.items()}
    reg_file = ARTIFACTS_DIR / "registry.json"
    if reg_file.exists():
        import json
        with open(reg_file, "r", encoding="utf-8") as f:
            base["rl_artifacts"] = json.load(f)
    return base


@app.post(
    "/recommendations/markets",
    response_model=MarketRecommendationResponse,
    dependencies=[Depends(verify_internal_token)],
)
def recommendations_markets(req: MarketRecommendationRequest):
    return recommend_market(req)


@app.post("/data/validate", response_model=DataQualityReport, dependencies=[Depends(verify_internal_token)])
def data_validate(records: List[dict]):
    if len(records) > MAX_VALIDATE_RECORDS:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Maximum {MAX_VALIDATE_RECORDS} records allowed per request.",
        )
    return validate_market_observations(records)


@app.post("/predict/price", response_model=PriceForecastResponse, dependencies=[Depends(verify_internal_token)])
def predict_price(req: PriceForecastRequest):
    return forecast_price_baseline(req)


@app.post("/optimize-vrp", response_model=MultiVehicleVRPResponse, dependencies=[Depends(verify_internal_token)])
def optimize_vrp(req: MultiVehicleVRPRequest) -> MultiVehicleVRPResponse:
    t0 = time.perf_counter()
    request_id = req.request_id or str(uuid.uuid4())
    n = len(req.distances_km)
    k = len(req.vehicles)

    if n < 2 or n > MAX_VRP_NODES or len(req.durations_min) != n or len(req.demands_kg) != n:
        return MultiVehicleVRPResponse(
            request_id=request_id,
            status="INFEASIBLE",
            runtime_ms=round((time.perf_counter() - t0) * 1000, 2),
            reason=f"Matrix dimensions and demands_kg length must match and be between 2 and {MAX_VRP_NODES}.",
        )

    if req.depot_index < 0 or req.depot_index >= n:
        return MultiVehicleVRPResponse(
            request_id=request_id,
            status="INFEASIBLE",
            runtime_ms=round((time.perf_counter() - t0) * 1000, 2),
            reason=f"depot_index ({req.depot_index}) out of bounds [0, {n - 1}].",
        )

    if req.pickup_delivery_pairs:
        for p_node, d_node in req.pickup_delivery_pairs:
            if not (0 <= p_node < n and 0 <= d_node < n):
                return MultiVehicleVRPResponse(
                    request_id=request_id,
                    status="INFEASIBLE",
                    runtime_ms=round((time.perf_counter() - t0) * 1000, 2),
                    reason=f"pickup_delivery_pairs ({p_node}, {d_node}) out of bounds [0, {n - 1}].",
                )

    if req.time_windows_min and len(req.time_windows_min) != n:
        return MultiVehicleVRPResponse(
            request_id=request_id,
            status="INFEASIBLE",
            runtime_ms=round((time.perf_counter() - t0) * 1000, 2),
            reason=f"time_windows_min length ({len(req.time_windows_min)}) must match node count ({n}).",
        )

    total_demand = sum(max(0.0, d) for d in req.demands_kg)
    total_cap = sum(v.capacity_kg for v in req.vehicles)
    if total_demand > total_cap:
        return MultiVehicleVRPResponse(
            request_id=request_id,
            status="INFEASIBLE",
            runtime_ms=round((time.perf_counter() - t0) * 1000, 2),
            reason=f"Total demand ({total_demand} kg) exceeds fleet capacity ({total_cap} kg).",
        )

    manager = pywrapcp.RoutingIndexManager(n, k, req.depot_index)
    routing = pywrapcp.RoutingModel(manager)

    for v_idx, veh in enumerate(req.vehicles):
        def make_v_transit(cost_per_km: float):
            def v_transit_cb(from_idx: int, to_idx: int) -> int:
                i = manager.IndexToNode(from_idx)
                j = manager.IndexToNode(to_idx)
                d = req.distances_km[i][j]
                t = req.durations_min[i][j]
                if d is None or t is None:
                    return 10**9
                return int(round((req.alpha_distance * d * (cost_per_km / 15.0) + req.beta_time * t) * 100))
            return v_transit_cb

        v_transit_idx = routing.RegisterTransitCallback(make_v_transit(veh.cost_per_km_inr))
        routing.SetArcCostEvaluatorOfVehicle(v_transit_idx, v_idx)
        if veh.fixed_cost_inr > 0:
            routing.SetFixedCostOfVehicle(int(round(veh.fixed_cost_inr * 100)), v_idx)

    def demand_cb(from_idx: int) -> int:
        return int(round(req.demands_kg[manager.IndexToNode(from_idx)] * 100))

    demand_idx = routing.RegisterUnaryTransitCallback(demand_cb)
    routing.AddDimensionWithVehicleCapacity(
        demand_idx,
        0,
        [int(round(v.capacity_kg * 100)) for v in req.vehicles],
        True,
        "Capacity",
    )

    def time_cb(from_idx: int, to_idx: int) -> int:
        i = manager.IndexToNode(from_idx)
        j = manager.IndexToNode(to_idx)
        t = req.durations_min[i][j]
        return 10**6 if t is None else int(round(t))

    time_idx = routing.RegisterTransitCallback(time_cb)
    max_horizon = max(v.max_duration_min for v in req.vehicles)
    routing.AddDimension(time_idx, 60, max_horizon, False, "Time")
    time_dim = routing.GetDimensionOrDie("Time")
    for v_idx, veh in enumerate(req.vehicles):
        time_dim.CumulVar(routing.End(v_idx)).SetMax(int(veh.max_duration_min))

    if req.time_windows_min and len(req.time_windows_min) == n:
        for node_idx, (tw_start, tw_end) in enumerate(req.time_windows_min):
            idx = manager.NodeToIndex(node_idx)
            time_dim.CumulVar(idx).SetRange(int(tw_start), int(tw_end))

    if req.pickup_delivery_pairs:
        for p_node, d_node in req.pickup_delivery_pairs:
            p_idx = manager.NodeToIndex(p_node)
            d_idx = manager.NodeToIndex(d_node)
            routing.AddPickupAndDelivery(p_idx, d_idx)
            routing.solver().Add(routing.VehicleVar(p_idx) == routing.VehicleVar(d_idx))
            routing.solver().Add(time_dim.CumulVar(p_idx) <= time_dim.CumulVar(d_idx))

    search_params = pywrapcp.DefaultRoutingSearchParameters()
    search_params.first_solution_strategy = routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
    search_params.local_search_metaheuristic = routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
    search_params.time_limit.seconds = req.time_limit_sec

    solution = routing.SolveWithParameters(search_params)
    runtime_ms = round((time.perf_counter() - t0) * 1000, 2)

    if not solution:
        return MultiVehicleVRPResponse(
            request_id=request_id,
            status="INFEASIBLE",
            runtime_ms=runtime_ms,
            reason="No feasible multi-vehicle route found within constraints.",
        )

    routes: List[VehicleRoute] = []
    for v_idx, veh in enumerate(req.vehicles):
        idx = routing.Start(v_idx)
        ordered: List[int] = []
        dist_km = 0.0
        dur_min = 0.0
        load_kg = 0.0
        while not routing.IsEnd(idx):
            node = manager.IndexToNode(idx)
            ordered.append(node)
            load_kg += max(0.0, req.demands_kg[node])
            next_idx = solution.Value(routing.NextVar(idx))
            if not routing.IsEnd(next_idx):
                nxt = manager.IndexToNode(next_idx)
                dist_km += req.distances_km[node][nxt] or 0.0
                dur_min += req.durations_min[node][nxt] or 0.0
            idx = next_idx
        ordered.append(manager.IndexToNode(idx))
        if len(ordered) > 2:
            routes.append(
                VehicleRoute(
                    vehicle_id=veh.vehicle_id,
                    ordered_indices=ordered,
                    total_distance_km=round(dist_km, 2),
                    total_duration_min=round(dur_min, 2),
                    total_load_kg=round(load_kg, 2),
                    capacity_utilization_pct=round((load_kg / veh.capacity_kg) * 100, 2),
                )
            )

    visited_nodes = {req.depot_index}
    for r in routes:
        visited_nodes.update(r.ordered_indices)
    unserved_nodes = [i for i in range(n) if i not in visited_nodes]

    return MultiVehicleVRPResponse(
        request_id=request_id,
        status="OPTIMIZED",
        objective_value=round(solution.ObjectiveValue() / 100.0, 2),
        runtime_ms=runtime_ms,
        routes=routes,
        unserved_nodes=unserved_nodes,
    )


@app.post("/optimize", response_model=OptimizeResponse, dependencies=[Depends(verify_internal_token)])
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
    manager = pywrapcp.RoutingIndexManager(n, 1, [0], [n - 1])
    routing = pywrapcp.RoutingModel(manager)

    def cost_cb(from_idx: int, to_idx: int) -> int:
        i = manager.IndexToNode(from_idx)
        j = manager.IndexToNode(to_idx)
        d = req.distances_km[i][j]
        t = req.durations_min[i][j]
        if d is None or t is None:
            return 10**9
        if req.objective == "time":
            return int(round(t * 100))
        if req.objective == "cost":
            return int(round(d * req.cost_per_km_inr * 100))
        return int(round(d * 100))

    cb_idx = routing.RegisterTransitCallback(cost_cb)
    routing.SetArcCostEvaluatorOfAllVehicles(cb_idx)

    if req.time_windows_min and len(req.time_windows_min) == n:
        def time_cb(from_idx: int, to_idx: int) -> int:
            i = manager.IndexToNode(from_idx)
            j = manager.IndexToNode(to_idx)
            t = req.durations_min[i][j]
            svc = req.service_times_min[i] if req.service_times_min and i < len(req.service_times_min) else 0
            return int(round((t if t is not None else 10**6) + svc))

        time_cb_idx = routing.RegisterTransitCallback(time_cb)
        routing.AddDimension(time_cb_idx, 60, 10000, False, "Time")
        time_dim = routing.GetDimensionOrDie("Time")
        for node_i, (tw_start, tw_end) in enumerate(req.time_windows_min):
            if node_i == 0:
                idx = routing.Start(0)
            elif node_i == n - 1:
                idx = routing.End(0)
            else:
                idx = manager.NodeToIndex(node_i)
            time_dim.CumulVar(idx).SetRange(int(tw_start), int(tw_end))

    search_params = pywrapcp.DefaultRoutingSearchParameters()
    search_params.first_solution_strategy = routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
    search_params.time_limit.seconds = 5
    solution = routing.SolveWithParameters(search_params)
    if not solution:
        return OptimizeResponse(status="INFEASIBLE", reason="No feasible single-vehicle route found.")

    ordered: List[int] = []
    dist = 0.0
    dur = 0.0
    idx = routing.Start(0)
    while not routing.IsEnd(idx):
        node = manager.IndexToNode(idx)
        ordered.append(node)
        nxt_idx = solution.Value(routing.NextVar(idx))
        nxt = manager.IndexToNode(nxt_idx)
        dist += req.distances_km[node][nxt] or 0.0
        dur += req.durations_min[node][nxt] or 0.0
        idx = nxt_idx
    ordered.append(manager.IndexToNode(idx))
    return OptimizeResponse(
        status="OPTIMIZED",
        ordered_indices=ordered,
        total_distance_km=round(dist, 2),
        total_duration_min=round(dur, 2),
    )
