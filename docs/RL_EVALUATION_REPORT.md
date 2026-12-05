# RL Evaluation Report

**Date:** 2026-12-05

- **Registry (`optimizer/artifacts/registry.json`):** Hardcoded Windows paths replaced with relative `artifacts/` paths.
- **Simulator & Policy Mode:** `ppo_market_policy` and `linucb_market_bandit` are explicitly labelled `EXPERIMENTAL_SIMULATION_MODEL` (`SIMULATION-TRAINED`).
- **Evaluation Comparison (200 episodes):**
  - `rule_baseline`: mean reward `45.1743`, mean net realization `INR 45,182.25`, infeasible action rate `0.0`.
  - `linucb_market_bandit`: mean reward `42.6487`, mean net realization `INR 42,656.13`, infeasible action rate `0.0`.
  - `ppo_market_policy`: mean reward `42.4242`, mean net realization `INR 42,470.91`, infeasible action rate `0.0`.
- **Conclusion:** `rule_baseline` outperforms both simulation-trained policies and remains the default production fallback.
