import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import numpy as np
from fastapi.testclient import TestClient
from gymnasium.utils.env_checker import check_env as gym_check_env
from stable_baselines3.common.env_checker import check_env as sb3_check_env

from main import app
from rl.bandit import LinUCBBandit, offline_policy_evaluation
from rl.env import BharatFarmMarketEnv
from rl.inference import CandidateMarketInput, MarketRecommendationRequest, recommend_market


def test_gymnasium_and_sb3_env_checker():
    env = BharatFarmMarketEnv(seed=42)
    gym_check_env(env, skip_render_check=True)
    sb3_check_env(env, warn=True)


def test_seeded_env_reproducibility():
    env1 = BharatFarmMarketEnv(seed=123)
    env2 = BharatFarmMarketEnv(seed=123)
    obs1, _ = env1.reset(seed=123)
    obs2, _ = env2.reset(seed=123)
    assert np.allclose(obs1, obs2)
    _, r1, _, _, i1 = env1.step(0)
    _, r2, _, _, i2 = env2.step(0)
    assert r1 == r2
    assert i1["selected_market_id"] == i2["selected_market_id"]


def test_linucb_and_ope():
    bandit = LinUCBBandit(n_features=4, n_actions=3, alpha=0.5)
    x = np.array([1.0, 0.5, 0.2, 0.1])
    a, scores = bandit.predict_ucb(x, [True, True, False])
    assert a in (0, 1)
    assert scores[2] == -np.inf
    bandit.update(x, a, 10.0)
    ope = offline_policy_evaluation(
        rewards=np.array([10.0, 12.0, 8.0]),
        propensities=np.array([0.5, 0.5, 0.5]),
        pi_target_probs=np.array([0.6, 0.4, 0.5]),
        q_hat=np.array([9.5, 11.0, 8.5]),
    )
    assert "dr" in ope and ope["n"] == 3


def test_safety_layer_rejects_infeasible_markets():
    req = MarketRecommendationRequest(
        farmer_id="f-1",
        crop="tomato",
        quantity_kg=500,
        candidates=[
            CandidateMarketInput(
                market_id="MKT-BAD",
                market_name="Blocked Mandi",
                modal_price_per_kg_inr=30,
                road_distance_km=20,
                road_duration_min=30,
                estimated_transport_cost_inr=500,
                is_road_accessible=False,
            ),
            CandidateMarketInput(
                market_id="MKT-GOOD",
                market_name="Open Mandi",
                modal_price_per_kg_inr=25,
                road_distance_km=25,
                road_duration_min=40,
                estimated_transport_cost_inr=600,
                pool_available=True,
                pool_remaining_kg=1000,
            ),
        ],
    )
    res = recommend_market(req)
    assert res.recommended_market_id == "MKT-GOOD"
    assert "MKT-BAD" not in res.feasible_market_ids
    assert any(r["market_id"] == "MKT-BAD" for r in res.rejected_markets)


def test_fastapi_recommendations_endpoint():
    client = TestClient(app)
    h = client.get("/health")
    assert h.status_code == 200
    resp = client.post(
        "/recommendations/markets",
        json={
            "farmer_id": "f-demo",
            "crop": "onion",
            "quantity_kg": 400,
            "candidates": [
                {
                    "market_id": "MKT-1",
                    "market_name": "Nashik APMC",
                    "modal_price_per_kg_inr": 28,
                    "road_distance_km": 22,
                    "road_duration_min": 35,
                    "estimated_transport_cost_inr": 700,
                    "pool_available": True,
                    "pool_remaining_kg": 1200,
                }
            ],
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["recommended_market_id"] == "MKT-1"
