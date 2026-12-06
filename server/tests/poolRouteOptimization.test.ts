import { describe, expect, it } from 'vitest';
import { buildDemoFarmerStops } from '../src/services/logistics/demoFarmerRouteBuilder.service.js';
import { optimizeExactPickupOrder } from '../src/services/logistics/exactPickupOptimizer.service.js';
import { RoadMatrix, RoutePoint } from '../src/services/logistics/roadRouting.service.js';

const point = (id: string, quantityKg = 0): RoutePoint => ({ id, label: id, latitude: 22, longitude: 88, quantityKg });

describe('demo pickup preview', () => {
  const geometry = [[88, 22], [88.1, 22.1], [88.2, 22.2], [88.3, 22.3]];
  it('creates deterministic 3-4 separated demo farms and keeps simulated cargo within capacity', () => {
    const three = buildDemoFarmerStops(geometry, 105, 5000, 'route-key');
    const four = buildDemoFarmerStops(geometry, 162, 5000, 'route-key');
    expect(three).toHaveLength(3);
    expect(four).toHaveLength(4);
    expect(four.map((farm) => farm.id)).toEqual(buildDemoFarmerStops(geometry, 162, 5000, 'route-key').map((farm) => farm.id));
    expect(new Set(four.map((farm) => `${farm.latitude.toFixed(4)},${farm.longitude.toFixed(4)}`)).size).toBe(4);
    expect(four.every((farm) => farm.demo && farm.displayName.includes('Demo Farmer'))).toBe(true);
    expect(four.reduce((sum, farm) => sum + Number(farm.quantityKg), 0)).toBeLessThanOrEqual(5000);
    expect(four.every((farm) => farm.quantityKg === 500)).toBe(true);
  });
  it('rejects unusable route geometry or insufficient capacity', () => {
    expect(buildDemoFarmerStops([[88, 22]], 80, 5000, 'key')).toHaveLength(0);
    expect(buildDemoFarmerStops(geometry, 80, 2, 'key')).toHaveLength(0);
  });
});

describe('exact ORS matrix sequence ranking', () => {
  it('evaluates every feasible sequence and ranks by distance, with duration for near ties', () => {
    const origin = point('origin'); const stops = [point('A', 100), point('B', 100), point('C', 100)]; const destination = point('destination');
    const distancesKm = Array.from({ length: 5 }, (_, from) => Array.from({ length: 5 }, (_, to) => from === to ? 0 : 10.005));
    const durationsMin = Array.from({ length: 5 }, (_, from) => Array.from({ length: 5 }, (_, to) => from === to ? 0 : 20));
    for (const [from, to] of [[0, 1], [1, 2], [2, 3], [3, 4]]) { distancesKm[from][to] = 10; durationsMin[from][to] = 1; }
    const result = optimizeExactPickupOrder(origin, stops, destination, { provider: 'openrouteservice', distancesKm, durationsMin }, 1000);
    expect(result.status).toBe('OPTIMIZED');
    expect(result.evaluatedPermutations).toBe(6);
    expect(result.candidates).toHaveLength(6);
    expect(result.orderedStops.map((stop) => stop.id)).toEqual(['A', 'B', 'C']);
  });
  it('rejects capacity overflow and disconnected matrix paths', () => {
    const result = optimizeExactPickupOrder(point('origin'), [point('farm', 800)], point('destination'), {
      provider: 'openrouteservice', distancesKm: [[0, null, 10], [null, 0, null], [null, null, 0]], durationsMin: [[0, null, 10], [null, 0, null], [null, null, 0]],
    } as RoadMatrix, 500);
    expect(result.status).toBe('INFEASIBLE');
    expect(result.reason).toMatch(/exceeds vehicle capacity/);
  });
});
