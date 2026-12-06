import { ApiClient } from '../../services/apiClient.js';

export interface RoutePoint {
  label: string;
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
  source?: 'gps' | 'default';
}

export interface MandiCoordinates {
  latitude: number;
  longitude: number;
}

export interface RoutePreviewResult {
  geometry: { type: 'LineString'; coordinates: number[][] };
  distanceKm: number;
  durationSeconds: number | null;
  routeType: 'road' | 'straight-line';
  message?: string;
  pickupPlaceName?: string | null;
}

export async function resolveMandiCoordinates(name: string, district: string, state: string): Promise<MandiCoordinates> {
  const response = await ApiClient.post<MandiCoordinates & { source?: string }>('/pools/mandi-coordinates', { name, district, state });
  if (!response.success || !response.data) {
    throw new Error(response.error?.message || 'Location of this mandi is not available.');
  }
  return { latitude: Number(response.data.latitude), longitude: Number(response.data.longitude) };
}

const straightLineFallback = (pickup: RoutePoint, destination: RoutePoint): RoutePreviewResult => {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = radians(destination.latitude - pickup.latitude);
  const dLng = radians(destination.longitude - pickup.longitude);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(radians(pickup.latitude)) * Math.cos(radians(destination.latitude)) * Math.sin(dLng / 2) ** 2;
  return {
    geometry: {
      type: 'LineString',
      coordinates: [[pickup.longitude, pickup.latitude], [destination.longitude, destination.latitude]],
    },
    distanceKm: Number((6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(2)),
    durationSeconds: null,
    routeType: 'straight-line',
    message: 'Showing straight-line distance',
  };
};

export async function getShortestRoute(pickup: RoutePoint, destination: RoutePoint): Promise<RoutePreviewResult> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await ApiClient.post<RoutePreviewResult>('/pools/route-preview', { pickup, destination });
    if (response.success && response.data?.geometry && Number.isFinite(Number(response.data.distanceKm))) {
      return response.data;
    }
  }
  return straightLineFallback(pickup, destination);
}
