# BharatFarm Net Profit Engine (Phase 1)

The Net Profit Engine is a deterministic, decimal-safe decision-support service (`server/src/services/netProfit.service.ts`, version `net-profit-v1.0.0`) that evaluates eligible agricultural markets by **expected net farmer return** rather than raw mandi modal price.

## Core Principles
1. **Decimal-safe arithmetic**: Uses `decimal.js` (`ROUND_HALF_UP` to 2 decimal places for INR).
2. **Honest provenance**: Distinguishes `VERIFIED_BUYER_ORDER` from `LIVE_AGMARKNET_MODAL`, never treats historical archive records as live prices, and never fabricates transport quotes or crop-loss percentages.
3. **Baseline pooled allocation**: Weight-proportional allocation across confirmed pool members with exact remainder adjustment so member shares sum exactly to the accepted quotation.
4. **No unsupported ML**: Deterministic arithmetic only in Phase 1; see `model-selection.md` for future forecasting criteria.
