"""
Reproducible Training & Evaluation Pipeline for BharatFarm RL & Bandit Models.
Saves artifacts to optimizer/artifacts/ on D: and updates registry.json.
"""
from __future__ import annotations

import hashlib
import json
import os
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List

import numpy as np
from stable_baselines3 import PPO

from rl.bandit import LinUCBBandit
from rl.env import BharatFarmMarketEnv

ARTIFACTS_DIR = Path(__file__).resolve().parent.parent / "artifacts"


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def rule_based_policy(env: BharatFarmMarketEnv) -> int:
    assert env.scenario is not None
    mask = env.feasible_action_mask()
    best_idx = -1
    best_net = -1e18
    for i, m in enumerate(env.scenario.markets[: env.n_markets]):
        if not mask[i]:
            continue
        net = env.remaining_qty_kg * m.modal_price_per_kg_inr - m.estimated_transport_cost_inr
        if net > best_net:
            best_net = net
            best_idx = i
    return best_idx if best_idx >= 0 else 0


def evaluate_policy(policy_fn, seeds: List[int]) -> Dict[str, float]:
    env = BharatFarmMarketEnv(seed=seeds[0])
    rewards = []
    nets = []
    spoilages = []
    infeasible = 0
    for s in seeds:
        obs, info = env.reset(seed=s)
        done = False
        ep_rew = 0.0
        last_info = {}
        while not done:
            act = policy_fn(env, obs, info)
            obs, r, term, trunc, last_info = env.step(act)
            ep_rew += r
            done = term or trunc
        rewards.append(ep_rew)
        nets.append(float(last_info.get("net_realization_inr", 0.0)))
        spoilages.append(float(last_info.get("spoilage_kg", 0.0)))
        if last_info.get("infeasible_action"):
            infeasible += 1

    nets_arr = np.array(nets)
    return {
        "mean_reward": round(float(np.mean(rewards)), 4),
        "mean_net_realization_inr": round(float(np.mean(nets_arr)), 2),
        "median_net_realization_inr": round(float(np.median(nets_arr)), 2),
        "p10_net_realization_inr": round(float(np.percentile(nets_arr, 10)), 2),
        "mean_spoilage_kg": round(float(np.mean(spoilages)), 2),
        "infeasible_action_rate": round(infeasible / max(1, len(seeds)), 4),
        "n_episodes": len(seeds),
    }


def train_and_evaluate(total_timesteps: int = 8000, seed: int = 42) -> Dict[str, dict]:
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    np.random.seed(seed)

    # 1. Train PPO
    train_env = BharatFarmMarketEnv(seed=seed)
    ppo_model = PPO("MlpPolicy", train_env, seed=seed, verbose=0, n_steps=256, batch_size=64)
    ppo_model.learn(total_timesteps=total_timesteps)
    ppo_path = ARTIFACTS_DIR / "ppo_market_policy.zip"
    ppo_model.save(str(ppo_path))

    # 2. Train LinUCB
    bandit = LinUCBBandit(n_features=16, n_actions=3, alpha=0.8)
    b_env = BharatFarmMarketEnv(seed=seed + 500)
    for ep in range(400):
        obs, info = b_env.reset(seed=seed + 500 + ep)
        mask = info["action_mask"][:3]
        if any(mask):
            a, _ = bandit.predict_ucb(obs, mask)
            _, r, _, _, _ = b_env.step(a)
            bandit.update(obs, a, r)
    bandit_path = ARTIFACTS_DIR / "linucb_bandit.npz"
    bandit.save(str(bandit_path))

    # 3. Held-out evaluation (seeds 2000..2199)
    eval_seeds = list(range(2000, 2200))
    rule_metrics = evaluate_policy(lambda e, o, i: rule_based_policy(e), eval_seeds)
    bandit_metrics = evaluate_policy(
        lambda e, o, i: bandit.predict_ucb(o, i["action_mask"][:3])[0] if any(i["action_mask"][:3]) else 0,
        eval_seeds,
    )
    ppo_metrics = evaluate_policy(
        lambda e, o, i: int(ppo_model.predict(o, deterministic=True)[0]),
        eval_seeds,
    )

    now_iso = datetime.now(timezone.utc).isoformat()
    registry = {
        "ppo_market_policy": {
            "model_name": "ppo_market_policy",
            "model_version": "1.0.0-sim",
            "algorithm": "PPO (Stable-Baselines3)",
            "dataset_type": "SIMULATION-TRAINED",
            "model_mode": "EXPERIMENTAL_SIMULATION_MODEL",
            "status": "TRAINED",
            "training_timesteps": total_timesteps,
            "seed": seed,
            "trained_at": now_iso,
            "artifact_path": str(ppo_path),
            "artifact_sha256": sha256_file(ppo_path),
            "evaluation_metrics": ppo_metrics,
        },
        "linucb_market_bandit": {
            "model_name": "linucb_market_bandit",
            "model_version": "1.0.0-sim",
            "algorithm": "LinUCB Contextual Bandit",
            "dataset_type": "SIMULATION-TRAINED",
            "model_mode": "EXPERIMENTAL_SIMULATION_MODEL",
            "status": "TRAINED",
            "training_episodes": 400,
            "seed": seed,
            "trained_at": now_iso,
            "artifact_path": str(bandit_path),
            "artifact_sha256": sha256_file(bandit_path),
            "evaluation_metrics": bandit_metrics,
        },
        "rule_baseline": {
            "model_name": "rule_baseline",
            "model_version": "1.0.0",
            "algorithm": "Deterministic Net-Realization Baseline",
            "dataset_type": "DETERMINISTIC_RULE",
            "model_mode": "RULE_BASELINE",
            "status": "TRAINED",
            "evaluation_metrics": rule_metrics,
        },
    }

    reg_path = ARTIFACTS_DIR / "registry.json"
    with open(reg_path, "w", encoding="utf-8") as f:
        json.dump(registry, f, indent=2)

    return registry


if __name__ == "__main__":
    t0 = time.perf_counter()
    res = train_and_evaluate()
    dt = round(time.perf_counter() - t0, 2)
    print(f"Training & evaluation completed in {dt}s")
    print(json.dumps(res, indent=2))
