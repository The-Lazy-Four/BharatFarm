# BharatFarm Logistics RL & Optimizer Deployment Package

This package contains the **BharatFarm Logistics RL & OR-Tools Optimizer** service, ready for standalone server or cloud deployment (Docker, Render, Railway, Fly.io, AWS ECS, GCP Cloud Run).

## 1. Quick Start (Docker — Recommended)

```bash
docker build -t bharatfarm-rl-optimizer .
docker run -d \
  -p 8001:8001 \
  -e ENVIRONMENT=production \
  -e OPTIMIZER_INTERNAL_TOKEN=your-strong-secret-token \
  bharatfarm-rl-optimizer
```

## 2. Quick Start (Python Virtualenv)

```bash
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
export ENVIRONMENT=production
export OPTIMIZER_INTERNAL_TOKEN=your-strong-secret-token
uvicorn main:app --host 0.0.0.0 --port 8001
```

## 3. Health & Model Status

- `GET /health` (unauthenticated, for cloud health checks)
- `GET /models/status` (requires `X-Internal-Token` header)

## 4. Logistics RL Market Recommendation Endpoint

- `POST /recommendations/markets` (requires `X-Internal-Token` header)
- Note: `ppo_market_policy` and `linucb_market_bandit` are `EXPERIMENTAL_SIMULATION_MODEL` artifacts. `rule_baseline` is the default safe policy unless overridden via `prefer_model`, and all actions are validated against the feasible action mask.

## 5. Backend Integration (`server/`)

Set these environment variables on the Node.js backend:

```env
OPTIMIZER_URL=https://your-deployed-optimizer-url
OPTIMIZER_INTERNAL_TOKEN=your-strong-secret-token
```
