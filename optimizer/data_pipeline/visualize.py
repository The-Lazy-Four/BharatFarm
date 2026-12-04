"""
Generate Evaluation & Data Quality Visualizations under data/reports/.
All charts are generated from actual training/evaluation outputs.
"""
from __future__ import annotations

import json
from pathlib import Path
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
REPORTS_DIR = REPO_ROOT / "data" / "reports"
REGISTRY_PATH = REPO_ROOT / "optimizer" / "artifacts" / "registry.json"


def generate_charts() -> list[str]:
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    generated: list[str] = []

    if REGISTRY_PATH.exists():
        with open(REGISTRY_PATH, "r", encoding="utf-8") as f:
            reg = json.load(f)

        models = ["rule_baseline", "linucb_market_bandit", "ppo_market_policy"]
        labels = ["Rule Baseline", "LinUCB Bandit", "PPO (Sim)"]
        means = [reg[m]["evaluation_metrics"]["mean_net_realization_inr"] for m in models]
        medians = [reg[m]["evaluation_metrics"]["median_net_realization_inr"] for m in models]
        p10s = [reg[m]["evaluation_metrics"]["p10_net_realization_inr"] for m in models]

        x = np.arange(len(labels))
        width = 0.25

        fig, ax = plt.subplots(figsize=(8, 5))
        ax.bar(x - width, means, width, label="Mean Net Realization (INR)")
        ax.bar(x, medians, width, label="Median Net Realization (INR)")
        ax.bar(x + width, p10s, width, label="P10 Net Realization (INR)")
        ax.set_ylabel("INR")
        ax.set_title("BharatFarm Held-Out Evaluation (200 Seeded Episodes)")
        ax.set_xticks(x)
        ax.set_xticklabels(labels)
        ax.legend()
        fig.tight_layout()

        out_path = REPORTS_DIR / "rl_baseline_comparison.png"
        fig.savefig(out_path, dpi=150)
        plt.close(fig)
        generated.append(str(out_path))

    return generated


if __name__ == "__main__":
    files = generate_charts()
    print("Generated charts:", files)
