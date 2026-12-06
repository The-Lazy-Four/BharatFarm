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
  alternatives?: Array<{ routeId: string; geometry: { type: 'LineString'; coordinates: number[][] }; distanceKm: number; durationSeconds: number | null }>;
  alternativesAvailable?: boolean;
  alternativesUnavailableReason?: string;
  journeyRoutes?: Array<{
    routeId: string; label: string; optimized: boolean; geometry: { type: 'LineString'; coordinates: number[][] };
    distanceKm: number; durationSeconds: number; matrixDistanceKm: number; matrixDurationMin: number;
    addedDistanceKm: number; addedDurationSeconds: number;
    orderedStops: Array<{ id: string; label: string; latitude: number; longitude: number; quantityKg?: number; demo?: boolean; displayName: string; farmLabel?: string; crop?: string; stopOrder: number }>;
  }>;
  directDistanceKm?: number;
  selectedJourneyId?: string;
  demoModeEnabled?: boolean;
  demoFarmers?: number;
  evaluatedPermutations?: number;
  totalCargoKg?: number;
  capacityKg?: number;
  capacityUtilizationPct?: number;
  warnings?: string[];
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

export async function getShortestRoute(pickup: RoutePoint, destination: RoutePoint, options?: { demoCapacityKg?: number }): Promise<RoutePreviewResult> {
  let lastError = 'OpenRouteService did not return a valid road route.';
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await ApiClient.post<RoutePreviewResult>('/pools/route-preview', { pickup, destination, ...(options?.demoCapacityKg ? { demoCapacityKg: options.demoCapacityKg } : {}) });
    if (response.success && response.data?.geometry && Number.isFinite(Number(response.data.distanceKm))) {
      return response.data;
    }
    lastError = response.error?.message || lastError;
  }
  throw new Error(lastError);
}
