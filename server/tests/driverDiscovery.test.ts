import { describe, expect, it } from 'vitest';
import { filterEligibleDrivers, selectShortestAvailableRoute } from '../src/services/logistics/driverDiscovery.service.js';

const now = Date.parse('2026-12-05T12:00:00.000Z');
const eligible = {
  driver_id: 'driver-1', name: 'Asha', max_capacity_kg: 5000, service_radius_km: 50,
  verification_status: 'verified', is_online: true, last_seen_at: new Date(now - 60_000).toISOString(),
  current_lat: 23.0225, current_lng: 72.5714,
};

describe('driver discovery', () => {
  it('requires verified, online drivers with enough capacity and fresh GPS within radius', () => {
    const candidates = [
      eligible,
      { ...eligible, driver_id: 'small', max_capacity_kg: 100 },
      { ...eligible, driver_id: 'unverified', verification_status: 'pending' },
      { ...eligible, driver_id: 'offline', is_online: false },
      { ...eligible, driver_id: 'stale', last_seen_at: new Date(now - 6 * 60_000).toISOString() },
      { ...eligible, driver_id: 'far', service_radius_km: 1, current_lat: 24.0, current_lng: 72.5714 },
    ];

    expect(filterEligibleDrivers(candidates, 500, { latitude: 23.0225, longitude: 72.5714 }, now))
      .toMatchObject([{ driverId: 'driver-1', maxCapacityKg: 5000 }]);
  });

  it('excludes test and demo profiles in production', () => {
    expect(filterEligibleDrivers([
      { ...eligible, is_test: true },
      { ...eligible, driver_id: 'demo', is_demo: true },
      { ...eligible, driver_id: 'real' },
    ], 500, { latitude: 23.0225, longitude: 72.5714 }, now, true).map((d) => d.driverId)).toEqual(['real']);
  });

  it('orders route alternatives by distance, independently of duration', () => {
    const routes = [
      { routeId: 'fast', distanceKm: 12, durationMin: 20, provider: 'test', profile: 'driving-car' as const },
      { routeId: 'short', distanceKm: 8, durationMin: 40, provider: 'test', profile: 'driving-car' as const },
    ];
    expect(selectShortestAvailableRoute(routes).map((route) => route.routeId)).toEqual(['short', 'fast']);
  });
});
