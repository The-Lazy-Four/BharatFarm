# Node-to-Python Integration (`OptimizerClientService`)

- **File**: `server/src/services/logistics/optimizerClient.service.ts`
- **Behavior**: Sends typed `MultiVehicleVRPRequest` to `OPTIMIZER_URL/optimize-vrp` with `request_id` correlation, `10s` timeout, and 1 bounded retry.
- **Fallback**: If Python service is unreachable, returns `status: "UNOPTIMIZED"` with explicit warning (never fakes an optimized route).
