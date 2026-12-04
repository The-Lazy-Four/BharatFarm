# BharatFarm RL Model Evidence & Documentary Summary

## Purpose
BharatFarm uses Reinforcement Learning (RL) and contextual bandits to recommend feasible mandi and shared-transport decisions that maximize **farmer-level net realization** (`NR = Gross Revenue - Transport Cost`) while accounting for weather-driven spoilage, delivery delays, pool capacity, and small-farmer fairness.

## Policies Evaluated
- **Rule Baseline (`rule_baseline`)**: Implemented, Evaluated, **Active Default**. Selects the feasible market with the highest immediate net realization.
- **LinUCB (`linucb_market_bandit`)**: Implemented, Trained (400 simulated episodes), Evaluated (`SIMULATION-TRAINED`, `EXPERIMENTAL_SIMULATION_MODEL`).
- **PPO (`ppo_market_policy`)**: Implemented, Trained (8,000 timesteps, Stable-Baselines3), Evaluated (`SIMULATION-TRAINED`, `EXPERIMENTAL_SIMULATION_MODEL`).

## Reproducibility Command
```bash
cd optimizer
.\.venv\Scripts\python.exe -m rl.evaluate --episodes 200 --seed 2000
```

## Missing-Metric Disclosure
- `04_training_reward_curve.png` is omitted because `rl.train` did not persist per-episode training logs; training curves are not fabricated from held-out evaluation data.
- Neither `PPO` nor `LinUCB` is marked **Real-world validated** or **Improved** over `rule_baseline`; `rule_baseline` remains the active inference policy.
