import itertools
from fastapi.testclient import TestClient
from main import app

client = TestClient(app)


def test_capacity_violation_returns_infeasible():
    res = client.post(
        "/optimize",
        json={
            "distances_km": [
                [0, 10, 20],
                [10, 0, 15],
                [20, 15, 0],
            ],
            "durations_min": [
                [0, 15, 30],
                [15, 0, 20],
                [30, 20, 0],
            ],
            "demands_kg": [0, 2000, 0],
            "vehicle_capacity_kg": 1500,
            "objective": "distance",
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "INFEASIBLE"
    assert "exceeds vehicle capacity" in data["reason"]


def test_time_window_violation_returns_infeasible():
    res = client.post(
        "/optimize",
        json={
            "distances_km": [
                [0, 50, 80],
                [50, 0, 40],
                [80, 40, 0],
            ],
            "durations_min": [
                [0, 60, 90],
                [60, 0, 50],
                [90, 50, 0],
            ],
            "demands_kg": [0, 500, 0],
            "vehicle_capacity_kg": 1000,
            "time_windows_min": [
                [0, 10],
                [0, 30],  # Impossible to reach in 60 min
                [0, 200],
            ],
            "objective": "time",
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "INFEASIBLE"


def test_four_stop_optimal_order_differs_from_input_and_matches_bruteforce():
    # 0 = depot, 1..4 = farms, 5 = destination mandi
    distances = [
        [0, 30, 5, 25, 40, 50],
        [30, 0, 25, 10, 12, 15],
        [5, 25, 0, 8, 30, 45],
        [25, 10, 8, 0, 14, 22],
        [40, 12, 30, 14, 0, 8],
        [50, 15, 45, 22, 8, 0],
    ]
    durations = [[d * 1.5 for d in row] for row in distances]
    demands = [0, 400, 300, 500, 200, 0]

    # Brute-force best permutation of [1, 2, 3, 4] starting at 0 and ending at 5
    best_dist = float("inf")
    best_order = None
    for perm in itertools.permutations([1, 2, 3, 4]):
        seq = [0, *perm, 5]
        dist = sum(distances[seq[i]][seq[i + 1]] for i in range(len(seq) - 1))
        if dist < best_dist:
            best_dist = dist
            best_order = seq

    res = client.post(
        "/optimize",
        json={
            "distances_km": distances,
            "durations_min": durations,
            "demands_kg": demands,
            "vehicle_capacity_kg": 2000,
            "objective": "distance",
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "OPTIMIZED"
    assert data["optimizer"] == "ortools"
    assert data["ordered_indices"] != [0, 1, 2, 3, 4, 5]
    assert data["total_distance_km"] == best_dist
    assert data["ordered_indices"] == best_order
    # Verify total_distance_km equals exact sum of all legs including final leg to destination
    leg_sum = sum(distances[best_order[i]][best_order[i + 1]] for i in range(len(best_order) - 1))
    assert data["total_distance_km"] == round(leg_sum, 2)
