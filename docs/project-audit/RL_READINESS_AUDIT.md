# RL READINESS AUDIT

**Verdict:** **SCAFFOLD ONLY (5% Readiness).** No trained RL policy, no simulator, no sequential transitions, and no deployment integration exist.

## Component Checklist

| RL Component | Status | Evidence |
|---|---|---|
| State definition | Present (schema only) | `RLStateSnapshot` in `optimizer/ml/rl_policy.py:5-10` |
| Action definition | Missing | No action space schema |
| Reward function | Present (deterministic formula) | `compute_farmer_reward()` (`rl_policy.py:20-36`): `net_realization_inr - transport_cost_inr - spoilage_inr - delay_penalty_inr` |
| Decision-time snapshots | Broken in DB | `decision_logs` has incompatible schemas in `016` vs `018`; `createDecisionLog` in `bookingLifecycle.service.ts:97-104` is unused |
| Sequential transitions | Missing | No trajectory/episode logging |
| Environment / Simulator | Missing | None |
| Training pipeline & Policy artifact | Missing | None (`rl_pool_policy` is `BLOCKED_BY_DATA` in `model_registry.py`) |
| Offline evaluation / Shadow mode / Safety | Missing | None; `rl_policy.py` is not even imported in `optimizer/main.py` |

**Recommendation:** Do not attempt RL training until real sequential operational data (`decision_logs`, `sale_records`, `farmer_payouts`) is collected and a calibrated simulator is built and validated against historical baselines.
