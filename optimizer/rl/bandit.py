"""
Contextual Bandit (LinUCB) + Offline Policy Evaluation (DM, IPS, DR)
for Single-Step Market Selection.
"""
from __future__ import annotations

from typing import Dict, List, Tuple
import numpy as np


class LinUCBBandit:
    """Disjoint LinUCB contextual bandit over candidate market actions."""

    def __init__(self, n_features: int, n_actions: int = 3, alpha: float = 0.8):
        self.n_features = n_features
        self.n_actions = n_actions
        self.alpha = alpha
        self.A = [np.eye(n_features, dtype=np.float64) for _ in range(n_actions)]
        self.b = [np.zeros((n_features, 1), dtype=np.float64) for _ in range(n_actions)]

    def predict_ucb(self, x: np.ndarray, feasible_mask: List[bool]) -> Tuple[int, np.ndarray]:
        x_col = x.reshape(-1, 1).astype(np.float64)
        scores = np.full(self.n_actions, -np.inf, dtype=np.float64)
        for a in range(self.n_actions):
            if not feasible_mask[a]:
                continue
            A_inv = np.linalg.inv(self.A[a])
            theta = A_inv @ self.b[a]
            mean = float((theta.T @ x_col)[0, 0])
            bonus = self.alpha * float(np.sqrt((x_col.T @ A_inv @ x_col)[0, 0]))
            scores[a] = mean + bonus
        best_a = int(np.argmax(scores))
        return best_a, scores

    def update(self, x: np.ndarray, action: int, reward: float) -> None:
        x_col = x.reshape(-1, 1).astype(np.float64)
        self.A[action] += x_col @ x_col.T
        self.b[action] += reward * x_col

    def save(self, path: str) -> None:
        np.savez(
            path,
            n_features=self.n_features,
            n_actions=self.n_actions,
            alpha=self.alpha,
            A=np.stack(self.A),
            b=np.stack(self.b),
        )

    @classmethod
    def load(cls, path: str) -> "LinUCBBandit":
        data = np.load(path)
        obj = cls(
            n_features=int(data["n_features"]),
            n_actions=int(data["n_actions"]),
            alpha=float(data["alpha"]),
        )
        obj.A = [data["A"][i] for i in range(obj.n_actions)]
        obj.b = [data["b"][i] for i in range(obj.n_actions)]
        return obj


def offline_policy_evaluation(
    rewards: np.ndarray,
    propensities: np.ndarray,
    pi_target_probs: np.ndarray,
    q_hat: np.ndarray,
) -> Dict[str, float]:
    """
    Compute Direct Method (DM), Inverse Propensity Scoring (IPS),
    and Doubly Robust (DR) estimates with 95% confidence interval.
    """
    n = len(rewards)
    if n == 0:
        return {"dm": 0.0, "ips": 0.0, "dr": 0.0, "dr_ci95": 0.0, "n": 0}

    safe_prop = np.clip(propensities, 1e-3, 1.0)
    weights = pi_target_probs / safe_prop

    dm = float(np.mean(q_hat))
    ips = float(np.mean(weights * rewards))
    dr_terms = q_hat + weights * (rewards - q_hat)
    dr = float(np.mean(dr_terms))
    dr_se = float(np.std(dr_terms, ddof=1) / np.sqrt(n)) if n > 1 else 0.0
    return {
        "dm": round(dm, 4),
        "ips": round(ips, 4),
        "dr": round(dr, 4),
        "dr_ci95": round(1.96 * dr_se, 4),
        "n": int(n),
    }
