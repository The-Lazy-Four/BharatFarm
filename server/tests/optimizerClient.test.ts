import { describe, it, expect, vi, afterEach } from 'vitest';
import { OptimizerClientService } from '../src/services/logistics/optimizerClient.service.js';

describe('OptimizerClientService (Node-to-Python VRP)', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('returns OPTIMIZED multi-vehicle routes when Python FastAPI responds', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        request_id: 'req-123',
        algorithm_version: 'ortools-vrp-v2.0.0',
        status: 'OPTIMIZED',
        objective_value: 42.5,
        runtime_ms: 12.4,
        routes: [
          {
            vehicle_id: 'veh-1',
            ordered_indices: [0, 1, 2, 0],
            total_distance_km: 35.0,
            total_duration_min: 55.0,
            total_load_kg: 800,
            capacity_utilization_pct: 80.0,
          },
        ],
        unserved_nodes: [],
        warnings: [],
      }),
    } as any);

    const res = await OptimizerClientService.optimizeMultiVehicleVRP({
      request_id: 'req-123',
      distances_km: [
        [0, 10, 20],
        [10, 0, 15],
        [20, 15, 0],
      ],
      durations_min: [
        [0, 15, 30],
        [15, 0, 25],
        [30, 25, 0],
      ],
      demands_kg: [0, 500, 300],
      vehicles: [{ vehicle_id: 'veh-1', capacity_kg: 1000 }],
    });

    expect(res.status).toBe('OPTIMIZED');
    expect(res.algorithm_version).toBe('ortools-vrp-v2.0.0');
    expect(res.routes).toHaveLength(1);
    expect(res.routes[0].capacity_utilization_pct).toBe(80.0);
  });

  it('returns explicit UNOPTIMIZED status when Python service is unreachable', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));

    const res = await OptimizerClientService.optimizeMultiVehicleVRP({
      distances_km: [
        [0, 10],
        [10, 0],
      ],
      durations_min: [
        [0, 15],
        [15, 0],
      ],
      demands_kg: [0, 500],
      vehicles: [{ vehicle_id: 'veh-1', capacity_kg: 1000 }],
    });

    expect(res.status).toBe('UNOPTIMIZED');
    expect(res.warnings[0]).toContain('UNOPTIMIZED');
    expect(res.reason).toContain('ECONNREFUSED');
  });

  it('returns UNAVAILABLE gracefully for predictPrice when Python AI service is offline', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));

    const res = await OptimizerClientService.predictPrice({
      commodity: 'Potato',
      market: 'Haldia',
      historical_modal_prices: [1900, 2000, 2100],
    });

    expect(res.status).toBe('UNAVAILABLE');
    expect(res.reason).toContain('ECONNREFUSED');
  });
});
