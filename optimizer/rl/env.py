"""
Gymnasium Environment for Sequential Market & Logistics Decision-Making.

State vector (16-dim normalized float32):
  0: quantity_kg / 5000.0
  1: inventory_age_days / 7.0
  2: daily_spoilage_rate * 10.0
  3: weather_risk
  4: remaining_horizon_days / 5.0
  5..7: market[0..2] normalized modal_price / 60.0
  8..10: market[0..2] normalized road_distance_km / 120.0
  11..13: market[0..2] normalized estimated_transport_cost / 5000.0
  14: best_pool_utilization
  15: fraction_feasible_markets

Actions (Discrete(4)):
  0: Select Market 0 (if feasible)
  1: Select Market 1 (if feasible)
  2: Select Market 2 (if feasible)
  3: Wait 1 day & reassess (if horizon > 1)
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple
import gymnasium as gym
from gymnasium import spaces
import numpy as np

from rl.simulator import CROP_PROFILES, SimulationScenario, generate_scenario


class BharatFarmMarketEnv(gym.Env):
    metadata = {"render_modes": []}

    def __init__(self, seed: int = 42, n_markets: int = 3):
        super().__init__()
        self.n_markets = n_markets
        self.base_seed = seed
        self._episode_idx = 0
        self.observation_space = spaces.Box(low=0.0, high=5.0, shape=(16,), dtype=np.float32)
        self.action_space = spaces.Discrete(n_markets + 1)  # markets + wait
        self.scenario: Optional[SimulationScenario] = None
        self.current_day = 0
        self.remaining_qty_kg = 0.0
        self._rng = np.random.default_rng(seed)

    def _get_obs(self) -> np.ndarray:
        assert self.scenario is not None
        profile = CROP_PROFILES[self.scenario.crop]
        rem_horizon = max(0, self.scenario.max_horizon_days - self.current_day)
        mkts = self.scenario.markets[: self.n_markets]

        prices = [m.modal_price_per_kg_inr / 60.0 for m in mkts]
        dists = [m.road_distance_km / 120.0 for m in mkts]
        costs = [m.estimated_transport_cost_inr / 5000.0 for m in mkts]
        best_util = max((m.pool_utilization for m in mkts if m.pool_available), default=0.0)
        feasible_frac = sum(1 for m in mkts if m.is_feasible(self.remaining_qty_kg)) / max(1, len(mkts))

        obs = np.array(
            [
                min(5.0, self.remaining_qty_kg / 5000.0),
                min(5.0, (self.scenario.inventory_age_days + self.current_day) / 7.0),
                min(5.0, profile.daily_spoilage_rate * 10.0),
                self.scenario.weather_risk,
                rem_horizon / 5.0,
                *prices,
                *dists,
                *costs,
                best_util,
                feasible_frac,
            ],
            dtype=np.float32,
        )
        return obs

    def feasible_action_mask(self) -> List[bool]:
        assert self.scenario is not None
        mask = [m.is_feasible(self.remaining_qty_kg) for m in self.scenario.markets[: self.n_markets]]
        can_wait = self.current_day < (self.scenario.max_horizon_days - 1)
        mask.append(can_wait)
        return mask

    def reset(
        self, *, seed: Optional[int] = None, options: Optional[Dict[str, Any]] = None
    ) -> Tuple[np.ndarray, Dict[str, Any]]:
        super().reset(seed=seed)
        if seed is not None:
            self._rng = np.random.default_rng(seed)
            ep_seed = seed
        else:
            self._episode_idx += 1
            ep_seed = self.base_seed + self._episode_idx

        self.scenario = generate_scenario(seed=ep_seed, n_markets=self.n_markets)
        self.current_day = 0
        self.remaining_qty_kg = self.scenario.quantity_kg
        return self._get_obs(), {"action_mask": self.feasible_action_mask()}

    def step(self, action: int) -> Tuple[np.ndarray, float, bool, bool, Dict[str, Any]]:
        assert self.scenario is not None
        profile = CROP_PROFILES[self.scenario.crop]
        mask = self.feasible_action_mask()

        # Safety layer: if infeasible action chosen, penalize and pick best feasible or terminate
        if action < 0 or action >= self.n_markets + 1 or not mask[action]:
            # Fallback to first feasible market if any, else end episode
            feasible_indices = [i for i, ok in enumerate(mask[: self.n_markets]) if ok]
            if not feasible_indices:
                return self._get_obs(), -5000.0, True, False, {"infeasible_action": True, "net_realization_inr": 0.0}
            action = feasible_indices[0]
            infeasible_penalty = -500.0
        else:
            infeasible_penalty = 0.0

        # Wait action
        if action == self.n_markets:
            self.current_day += 1
            spoilage_loss = self.remaining_qty_kg * profile.daily_spoilage_rate * (1.0 + 0.3 * self.scenario.weather_risk)
            self.remaining_qty_kg = max(0.0, self.remaining_qty_kg - spoilage_loss)
            # Market prices evolve
            for m in self.scenario.markets:
                shock = float(self._rng.normal(0.0, profile.price_volatility * 0.5))
                m.modal_price_per_kg_inr = round(max(5.0, m.modal_price_per_kg_inr * (1.0 + shock)), 2)

            if self.current_day >= self.scenario.max_horizon_days:
                return self._get_obs(), -2000.0, True, False, {"expired": True, "net_realization_inr": 0.0}
            return self._get_obs(), -50.0, False, False, {"waited": True, "spoilage_loss_kg": round(spoilage_loss, 2)}

        # Market selection action
        mkt = self.scenario.markets[action]
        gross_revenue = self.remaining_qty_kg * mkt.modal_price_per_kg_inr
        transport_cost = mkt.estimated_transport_cost_inr
        delay_penalty = self.current_day * 100.0
        fairness_bonus = 150.0 if mkt.pool_available else 0.0
        net_realization = gross_revenue - transport_cost
        reward = (net_realization - delay_penalty + fairness_bonus + infeasible_penalty) / 1000.0

        info = {
            "selected_market_id": mkt.market_id,
            "net_realization_inr": round(net_realization, 2),
            "gross_revenue_inr": round(gross_revenue, 2),
            "transport_cost_inr": round(transport_cost, 2),
            "spoilage_kg": round(self.scenario.quantity_kg - self.remaining_qty_kg, 2),
            "used_pool": mkt.pool_available,
        }
        return self._get_obs(), float(reward), True, False, info
