"""
Sequential Agricultural Logistics Gymnasium Environment for BharatFarm.

Models multi-step transitions:
  - Mandi selection & transport mode (join existing pool vs create pool / wait)
  - Dynamic pool capacity changes (other farmers joining/leaving)
  - Transporter acceptance / rejection & cancellation risk
  - Delivery delay & weather-driven spoilage progression
  - Fairness-aware farmer-level net realization reward:
      R_i = alpha * Normalize(NR_i) - beta * S_i - gamma * D_i - delta * U_i - epsilon * F_i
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
        self.action_space = spaces.Discrete(n_markets + 1)  # 0..n_markets-1: select market, n_markets: wait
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

        return np.array(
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

    def _advance_market_and_pool_dynamics(self) -> None:
        assert self.scenario is not None
        profile = CROP_PROFILES[self.scenario.crop]
        for m in self.scenario.markets:
            shock = float(self._rng.normal(0.0, profile.price_volatility * 0.5))
            m.modal_price_per_kg_inr = round(max(5.0, m.modal_price_per_kg_inr * (1.0 + shock)), 2)
            # Other farmers joining/leaving pool changes remaining capacity
            if m.pool_available:
                delta_kg = float(self._rng.normal(0.0, 350.0))
                m.pool_remaining_kg = round(float(np.clip(m.pool_remaining_kg + delta_kg, 0.0, 5000.0)), 1)
                m.pool_utilization = round(1.0 - (m.pool_remaining_kg / 5000.0), 3)

    def step(self, action: int) -> Tuple[np.ndarray, float, bool, bool, Dict[str, Any]]:
        assert self.scenario is not None
        profile = CROP_PROFILES[self.scenario.crop]
        mask = self.feasible_action_mask()

        infeasible_penalty = 0.0
        if action < 0 or action >= self.n_markets + 1 or not mask[action]:
            feasible_indices = [i for i, ok in enumerate(mask[: self.n_markets]) if ok]
            if not feasible_indices:
                return self._get_obs(), -5.0, True, False, {"infeasible_action": True, "net_realization_inr": 0.0}
            action = feasible_indices[0]
            infeasible_penalty = -0.5

        # Wait action
        if action == self.n_markets:
            self.current_day += 1
            spoilage_loss = self.remaining_qty_kg * profile.daily_spoilage_rate * (1.0 + 0.3 * self.scenario.weather_risk)
            self.remaining_qty_kg = max(0.0, self.remaining_qty_kg - spoilage_loss)
            self._advance_market_and_pool_dynamics()

            if self.current_day >= self.scenario.max_horizon_days:
                return self._get_obs(), -2.0, True, False, {"expired": True, "net_realization_inr": 0.0}
            return self._get_obs(), -0.05, False, False, {"waited": True, "spoilage_loss_kg": round(spoilage_loss, 2)}

        # Market selection: simulate transporter acceptance / rejection (10% rejection if no pool)
        mkt = self.scenario.markets[action]
        if not mkt.pool_available and self._rng.random() < 0.10 and self.current_day < self.scenario.max_horizon_days - 1:
            self.current_day += 1
            self._advance_market_and_pool_dynamics()
            return self._get_obs(), -0.15, False, False, {"transporter_rejected": True}

        # Delivery delay & spoilage
        delay_days = 1 if (self.scenario.weather_risk > 0.6 and self._rng.random() < 0.25) else 0
        transit_spoilage_kg = self.remaining_qty_kg * profile.daily_spoilage_rate * 0.5 * delay_days
        delivered_qty_kg = max(0.0, self.remaining_qty_kg - transit_spoilage_kg)

        gross_revenue = delivered_qty_kg * mkt.modal_price_per_kg_inr
        transport_cost = mkt.estimated_transport_cost_inr
        net_realization = gross_revenue - transport_cost

        # Fairness-aware reward components:
        # alpha * Normalize(NR) - beta * S - gamma * D - delta * U - epsilon * F
        alpha_nr = net_realization / 1000.0
        beta_spoilage = 0.02 * (self.scenario.quantity_kg - delivered_qty_kg)
        gamma_delay = 0.10 * (self.current_day + delay_days)
        delta_untransported = 0.01 * max(0.0, self.scenario.quantity_kg - delivered_qty_kg)
        # Small-farmer cost-share fairness bonus/penalty
        cost_per_kg = transport_cost / max(1.0, delivered_qty_kg)
        epsilon_fairness = 0.2 * max(0.0, cost_per_kg - 3.0)

        reward = alpha_nr - beta_spoilage - gamma_delay - delta_untransported - epsilon_fairness + infeasible_penalty

        info = {
            "selected_market_id": mkt.market_id,
            "net_realization_inr": round(net_realization, 2),
            "gross_revenue_inr": round(gross_revenue, 2),
            "transport_cost_inr": round(transport_cost, 2),
            "delivered_qty_kg": round(delivered_qty_kg, 2),
            "spoilage_kg": round(self.scenario.quantity_kg - delivered_qty_kg, 2),
            "delay_days": delay_days,
            "used_pool": mkt.pool_available,
        }
        return self._get_obs(), float(reward), True, False, info
