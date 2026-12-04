"""
Controlled 3-Policy Evaluation & Documentary Graph Generator for BharatFarm RL.
Usage: python -m rl.evaluate --episodes 200 --seed 2000
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from stable_baselines3 import PPO

from rl.bandit import LinUCBBandit
from rl.env import BharatFarmMarketEnv
from rl.train import rule_based_policy

OPTIMIZER_DIR = Path(__file__).resolve().parent.parent
ARTIFACTS_DIR = OPTIMIZER_DIR / "artifacts"
EVIDENCE_DIR = OPTIMIZER_DIR / "reports" / "rl_model_evidence"
GRAPHS_DIR = EVIDENCE_DIR / "graphs"
MANIFESTS_DIR = EVIDENCE_DIR / "manifests"


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def jains_fairness(values: np.ndarray) -> float:
    pos = np.maximum(values, 0.0)
    denom = len(pos) * float(np.sum(pos**2))
    if denom <= 0:
        return 0.0
    return float((np.sum(pos) ** 2) / denom)


def bootstrap_ci95(diffs: np.ndarray, n_boot: int = 1000, seed: int = 42) -> List[float]:
    rng = np.random.default_rng(seed)
    means = [float(np.mean(rng.choice(diffs, size=len(diffs), replace=True))) for _ in range(n_boot)]
    return [round(float(np.percentile(means, 2.5)), 2), round(float(np.percentile(means, 97.5)), 2)]


def run_evaluation(episodes: int = 200, start_seed: int = 2000) -> None:
    ppo_path = ARTIFACTS_DIR / "ppo_market_policy.zip"
    bandit_path = ARTIFACTS_DIR / "linucb_bandit.npz"
    if not ppo_path.exists() or not bandit_path.exists():
        print("ERROR: Missing trained model artifacts in optimizer/artifacts/", file=sys.stderr)
        sys.exit(1)

    ppo_model = PPO.load(str(ppo_path))
    bandit = LinUCBBandit.load(str(bandit_path))

    EVIDENCE_DIR.mkdir(parents=True, exist_ok=True)
    GRAPHS_DIR.mkdir(parents=True, exist_ok=True)
    MANIFESTS_DIR.mkdir(parents=True, exist_ok=True)

    seeds = list(range(start_seed, start_seed + episodes))
    policies = {
        "Rule Baseline": lambda e, o, i: rule_based_policy(e),
        "LinUCB": lambda e, o, i: bandit.predict_ucb(o, i["action_mask"][:3])[0] if any(i["action_mask"][:3]) else 0,
        "PPO": lambda e, o, i: int(ppo_model.predict(o, deterministic=True)[0]),
    }

    all_rows: List[Dict[str, Any]] = []
    by_policy: Dict[str, List[Dict[str, Any]]] = {p: [] for p in policies}

    for pname, pfn in policies.items():
        env = BharatFarmMarketEnv(seed=start_seed)
        for s in seeds:
            obs, info = env.reset(seed=s)
            done = False
            ep_rew = 0.0
            last_info: Dict[str, Any] = {}
            steps = 0
            while not done:
                act = pfn(env, obs, info)
                obs, r, term, trunc, last_info = env.step(act)
                ep_rew += r
                steps += 1
                done = term or trunc

            qty_delivered = float(last_info.get("delivered_qty_kg", 0.0))
            t_cost = float(last_info.get("transport_cost_inr", 0.0))
            row = {
                "policy": pname,
                "seed": s,
                "episode_reward": round(ep_rew, 4),
                "net_realization_inr": float(last_info.get("net_realization_inr", 0.0)),
                "gross_revenue_inr": float(last_info.get("gross_revenue_inr", 0.0)),
                "transport_cost_inr": t_cost,
                "cost_per_kg_inr": round(t_cost / max(1.0, qty_delivered), 4),
                "delivered_qty_kg": qty_delivered,
                "spoilage_kg": float(last_info.get("spoilage_kg", 0.0)),
                "delay_days": int(last_info.get("delay_days", 0)),
                "used_pool": int(bool(last_info.get("used_pool", False))),
                "infeasible": int(bool(last_info.get("infeasible_action", False))),
            }
            all_rows.append(row)
            by_policy[pname].append(row)

    # Save episode_results.csv
    ep_csv = EVIDENCE_DIR / "episode_results.csv"
    with open(ep_csv, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(all_rows[0].keys()))
        writer.writeheader()
        writer.writerows(all_rows)

    # Paired comparisons vs Rule Baseline
    rule_nr = np.array([r["net_realization_inr"] for r in by_policy["Rule Baseline"]])
    paired_rows: List[Dict[str, Any]] = []
    summary: Dict[str, Any] = {}

    for pname, rows in by_policy.items():
        nr = np.array([r["net_realization_inr"] for r in rows])
        rew = np.array([r["episode_reward"] for r in rows])
        spoil = np.array([r["spoilage_kg"] for r in rows])
        delay = np.array([r["delay_days"] for r in rows])
        cpkg = np.array([r["cost_per_kg_inr"] for r in rows])
        pool_pct = float(np.mean([r["used_pool"] for r in rows]) * 100.0)

        diff = nr - rule_nr
        summary[pname] = {
            "mean_net_realization_inr": round(float(np.mean(nr)), 2),
            "median_net_realization_inr": round(float(np.median(nr)), 2),
            "p10_net_realization_inr": round(float(np.percentile(nr, 10)), 2),
            "p25_net_realization_inr": round(float(np.percentile(nr, 25)), 2),
            "p75_net_realization_inr": round(float(np.percentile(nr, 75)), 2),
            "p90_net_realization_inr": round(float(np.percentile(nr, 90)), 2),
            "std_net_realization_inr": round(float(np.std(nr, ddof=1)), 2),
            "iqr_net_realization_inr": round(float(np.percentile(nr, 75) - np.percentile(nr, 25)), 2),
            "jains_fairness_index": round(jains_fairness(nr), 4),
            "mean_episode_reward": round(float(np.mean(rew)), 4),
            "mean_spoilage_kg": round(float(np.mean(spoil)), 3),
            "mean_delay_days": round(float(np.mean(delay)), 3),
            "mean_cost_per_kg_inr": round(float(np.mean(cpkg)), 3),
            "pool_utilization_pct": round(pool_pct, 2),
            "paired_mean_diff_vs_rule_inr": round(float(np.mean(diff)), 2),
            "paired_ci95_inr": bootstrap_ci95(diff) if pname != "Rule Baseline" else [0.0, 0.0],
            "win_pct_vs_rule": round(float(np.mean(diff > 1.0) * 100.0), 2),
            "tie_pct_vs_rule": round(float(np.mean(np.abs(diff) <= 1.0) * 100.0), 2),
            "loss_pct_vs_rule": round(float(np.mean(diff < -1.0) * 100.0), 2),
        }
        if pname != "Rule Baseline":
            paired_rows.append(
                {
                    "policy": pname,
                    "mean_diff_inr": summary[pname]["paired_mean_diff_vs_rule_inr"],
                    "ci95_low_inr": summary[pname]["paired_ci95_inr"][0],
                    "ci95_high_inr": summary[pname]["paired_ci95_inr"][1],
                    "win_pct": summary[pname]["win_pct_vs_rule"],
                    "tie_pct": summary[pname]["tie_pct_vs_rule"],
                    "loss_pct": summary[pname]["loss_pct_vs_rule"],
                }
            )

    with open(EVIDENCE_DIR / "paired_comparison_results.csv", "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(paired_rows[0].keys()))
        writer.writeheader()
        writer.writerows(paired_rows)

    with open(EVIDENCE_DIR / "metrics_summary.json", "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)

    # Generate 300-DPI Documentary Graphs
    p_names = list(policies.keys())
    colors = ["#2e7d32", "#1565c0", "#ef6c00"]

    # 01: Farmer Net Realization
    fig, ax = plt.subplots(figsize=(7, 4.5))
    means = [summary[p]["mean_net_realization_inr"] for p in p_names]
    ax.bar(p_names, means, color=colors)
    ax.set_ylabel("Mean Net Realization (INR)")
    ax.set_title(f"Farmer Net Realization Comparison (n={episodes} episodes)")
    fig.tight_layout()
    fig.savefig(GRAPHS_DIR / "01_farmer_net_realization.png", dpi=300)
    plt.close(fig)

    # 02: Net Realization Distribution
    fig, ax = plt.subplots(figsize=(7, 4.5))
    ax.boxplot([[r["net_realization_inr"] for r in by_policy[p]] for p in p_names], tick_labels=p_names)
    ax.set_ylabel("Net Realization (INR)")
    ax.set_title("Farmer Net Realization Distribution")
    fig.tight_layout()
    fig.savefig(GRAPHS_DIR / "02_net_realization_distribution.png", dpi=300)
    plt.close(fig)

    # 03: Episode Reward Distribution
    fig, ax = plt.subplots(figsize=(7, 4.5))
    ax.boxplot([[r["episode_reward"] for r in by_policy[p]] for p in p_names], tick_labels=p_names)
    ax.set_ylabel("Episode Reward")
    ax.set_title("Episode Reward Distribution")
    fig.tight_layout()
    fig.savefig(GRAPHS_DIR / "03_episode_reward_distribution.png", dpi=300)
    plt.close(fig)

    # 05: Spoilage Comparison
    fig, ax = plt.subplots(figsize=(7, 4.5))
    ax.bar(p_names, [summary[p]["mean_spoilage_kg"] for p in p_names], color=colors)
    ax.set_ylabel("Mean Spoiled Quantity (kg)")
    ax.set_title("Spoilage Comparison Across Policies")
    fig.tight_layout()
    fig.savefig(GRAPHS_DIR / "05_spoilage_comparison.png", dpi=300)
    plt.close(fig)

    # 06: Delivery Delay
    fig, ax = plt.subplots(figsize=(7, 4.5))
    ax.bar(p_names, [summary[p]["mean_delay_days"] for p in p_names], color=colors)
    ax.set_ylabel("Mean Delay (days)")
    ax.set_title("Delivery Delay Comparison")
    fig.tight_layout()
    fig.savefig(GRAPHS_DIR / "06_delivery_delay_comparison.png", dpi=300)
    plt.close(fig)

    # 07: Transport Efficiency
    fig, ax = plt.subplots(figsize=(7, 4.5))
    ax.bar(p_names, [summary[p]["mean_cost_per_kg_inr"] for p in p_names], color=colors)
    ax.set_ylabel("Mean Transport Cost (INR/kg)")
    ax.set_title("Transport Cost per Kilogram")
    fig.tight_layout()
    fig.savefig(GRAPHS_DIR / "07_transport_efficiency.png", dpi=300)
    plt.close(fig)

    # 08: Farmer Fairness (P10 & Jain's Index)
    fig, ax = plt.subplots(figsize=(7, 4.5))
    ax.bar(p_names, [summary[p]["p10_net_realization_inr"] for p in p_names], color=colors)
    ax.set_ylabel("10th Percentile Net Realization (INR)")
    ax.set_title("Farmer Fairness: P10 Net Realization")
    fig.tight_layout()
    fig.savefig(GRAPHS_DIR / "08_farmer_fairness.png", dpi=300)
    plt.close(fig)

    # 09: Farmer Benefit Analysis (Win/Tie/Loss vs Rule)
    fig, ax = plt.subplots(figsize=(7, 4.5))
    learned = ["LinUCB", "PPO"]
    wins = [summary[p]["win_pct_vs_rule"] for p in learned]
    ties = [summary[p]["tie_pct_vs_rule"] for p in learned]
    losses = [summary[p]["loss_pct_vs_rule"] for p in learned]
    x = np.arange(len(learned))
    ax.bar(x, wins, label="Gain vs Rule (%)")
    ax.bar(x, ties, bottom=wins, label="No Change (%)")
    ax.bar(x, losses, bottom=np.array(wins) + np.array(ties), label="Loss vs Rule (%)")
    ax.set_xticks(x)
    ax.set_xticklabels(learned)
    ax.set_ylabel("Percentage of Scenarios (%)")
    ax.set_title("Farmer-Level Benefit vs Rule Baseline")
    ax.legend()
    fig.tight_layout()
    fig.savefig(GRAPHS_DIR / "09_farmer_benefit_analysis.png", dpi=300)
    plt.close(fig)

    # 10: Overall Performance Dashboard
    fig, axes = plt.subplots(1, 3, figsize=(13, 4.2))
    axes[0].bar(p_names, means, color=colors)
    axes[0].set_title("Mean Net Realization (INR)")
    axes[1].bar(p_names, [summary[p]["p10_net_realization_inr"] for p in p_names], color=colors)
    axes[1].set_title("P10 Net Realization (INR)")
    axes[2].bar(p_names, [summary[p]["pool_utilization_pct"] for p in p_names], color=colors)
    axes[2].set_title("Pool Utilization (%)")
    fig.suptitle(f"BharatFarm RL Evaluation Dashboard (n={episodes} matched episodes)")
    fig.tight_layout()
    fig.savefig(GRAPHS_DIR / "10_overall_performance_dashboard.png", dpi=300)
    plt.close(fig)

    # Manifest of all generated evidence artifacts
    manifest = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "episodes": episodes,
        "seeds": f"{start_seed}..{start_seed + episodes - 1}",
        "artifacts": {
            "ppo_market_policy.zip": sha256_file(ppo_path),
            "linucb_bandit.npz": sha256_file(bandit_path),
            "episode_results.csv": sha256_file(ep_csv),
            "metrics_summary.json": sha256_file(EVIDENCE_DIR / "metrics_summary.json"),
        },
        "graphs": {p.name: sha256_file(p) for p in sorted(GRAPHS_DIR.glob("*.png"))},
    }
    with open(MANIFESTS_DIR / "artifact_manifest.json", "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)

    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--episodes", type=int, default=200)
    parser.add_argument("--seed", type=int, default=2000)
    args = parser.parse_args()
    run_evaluation(episodes=args.episodes, start_seed=args.seed)
