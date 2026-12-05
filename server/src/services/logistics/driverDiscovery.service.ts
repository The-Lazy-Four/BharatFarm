import type { RouteAlternative } from './roadRouting.service.js';

export interface DriverDiscoveryProfile {
  driver_id: string;
  name?: string | null;
  full_name?: string | null;
  vehicle_type?: string | null;
  max_capacity_kg: number | string;
  service_radius_km: number | string;
  verification_status: string;
  is_online: boolean;
  last_seen_at: string | null;
  current_lat: number | string | null;
  current_lng: number | string | null;
  is_test?: boolean;
  is_demo?: boolean;
  rating?: number | string | null;
}

export interface PickupCoordinate { latitude: number; longitude: number; }

export function distanceKm(a: PickupCoordinate, b: PickupCoordinate): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = radians(b.latitude - a.latitude);
  const dLon = radians(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function filterEligibleDrivers(
  profiles: DriverDiscoveryProfile[],
  loadKg: number,
  pickup: PickupCoordinate,
  nowMs = Date.now(),
  production = false,
) {
  return profiles.flatMap((driver) => {
    const verified = ['verified', 'approved'].includes(String(driver.verification_status || '').toLowerCase());
    if (!verified || !driver.is_online || (production && (driver.is_test || driver.is_demo))) return [];
    const lastSeenMs = driver.last_seen_at ? new Date(driver.last_seen_at).getTime() : Number.NaN;
    if (Number(driver.max_capacity_kg) < loadKg || !Number.isFinite(lastSeenMs) || nowMs - lastSeenMs > 5 * 60_000) return [];
    const lat = Number(driver.current_lat);
    const lng = Number(driver.current_lng);
    if (driver.current_lat === null || driver.current_lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) return [];
    // Keep discovery local to the requested 50 km maximum, even when a
    // driver's configured service area is larger.
    const radiusKm = Math.min(Number(driver.service_radius_km || 0), 50);
    const approxDistanceKm = distanceKm(pickup, { latitude: lat, longitude: lng });
    if (!radiusKm || approxDistanceKm > radiusKm) return [];
    return [{
      driverId: driver.driver_id,
      name: driver.name || driver.full_name || 'Driver',
      vehicleType: driver.vehicle_type || 'Vehicle not set',
      maxCapacityKg: Number(driver.max_capacity_kg),
      serviceRadiusKm: radiusKm,
      lastActiveAt: driver.last_seen_at,
      verificationStatus: driver.verification_status,
      distanceKm: Number(approxDistanceKm.toFixed(1)),
      estimatedCostInr: Math.round(approxDistanceKm * 15),
      costBasis: 'Indicative ₹15/km; final fare comes from the driver',
      rating: Number(driver.rating || 0),
      isDemo: Boolean(driver.is_test || driver.is_demo),
    }];
  }).sort((a, b) => a.distanceKm - b.distanceKm);
}

export function selectShortestAvailableRoute(routes: RouteAlternative[]): RouteAlternative[] {
  return [...routes].sort((a, b) => a.distanceKm - b.distanceKm);
}
