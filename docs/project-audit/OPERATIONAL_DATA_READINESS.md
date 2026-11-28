# Operational Data Readiness

| Future Model | Required Observations | Currently Available? | Quality Gaps |
|---|---|---|---|
| Mandi price forecasting | Market-commodity daily time series | Partial (AGMARKNET live + historical) | Needs scheduled persistence (`POST /api/smart-mandi/prices/sync`) |
| Transport-cost regression | Actual quotes & final trip expenses | Schema ready (`016`) | No executed trips in DB yet |
| Spoilage prediction | Measured pickup & delivered quantities | Schema ready (`016`) | No measured trip spoilage records yet |
| Demand forecasting | Real buyer orders & outcomes | Schema ready (`016`) | No live buyer orders yet |
| RL | State, actions, alternatives, rewards | Schema ready (`decision_logs`) | No counterfactual/reward history yet |
