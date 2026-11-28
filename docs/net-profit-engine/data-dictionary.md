# Data Dictionary

- `harvestedQuintals`: Harvested quantity in quintals (`kg / 100`).
- `saleableQuintals`: `harvestedQuintals * (1 - lossFraction)`.
- `expectedPricePerQuintalInr`: Verified buyer order price or live AGMARKNET modal price (`INR/Quintal`).
- `priceSource`: `VERIFIED_BUYER_ORDER` | `LIVE_AGMARKNET_MODAL`.
- `lossStatus`: `EXPLICIT_ESTIMATE` | `UNAVAILABLE`.
- `completenessStatus`: `COMPLETE` (all required inputs including transport quote and loss estimate present) | `PROVISIONAL` (one or more inputs missing).
- `missingInputs`: Explicit list of missing fields (e.g., `accepted_transport_quote`, `post_harvest_loss_estimate`).
