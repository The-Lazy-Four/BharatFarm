import { config } from '../../config/env.js';

export interface RoutePreviewPoint {
  label: string;
  latitude: number;
  longitude: number;
}

export interface ShortestRoutePreview {
  geometry: { type: 'LineString'; coordinates: number[][] };
  distanceKm: number;
  durationSeconds: number | null;
  routeType: 'road' | 'straight-line';
  alternatives?: Array<{ routeId: string; geometry: { type: 'LineString'; coordinates: number[][] }; distanceKm: number; durationSeconds: number | null }>;
  alternativesAvailable?: boolean;
  alternativesUnavailableReason?: string;
  message?: string;
}

const requestTimes: number[] = [];
const routeCache = new Map<string, ShortestRoutePreview>();
const geocodeCache = new Map<string, { latitude: number; longitude: number }>();

async function throttleOrsRequests(): Promise<void> {
  const now = Date.now();
  while (requestTimes.length && now - requestTimes[0] >= 60_000) requestTimes.shift();
  if (requestTimes.length >= 40) throw new Error('OpenRouteService returned HTTP 429.');
  requestTimes.push(now);
}

const isValidPoint = (point: RoutePreviewPoint) =>
  Number.isFinite(point.latitude) && Math.abs(point.latitude) <= 90
  && Number.isFinite(point.longitude) && Math.abs(point.longitude) <= 180;

const getApiBase = () => config.orsBaseUrl.replace(/\/$/, '');

async function requestJson(url: string, init: RequestInit, retries = 1): Promise<{ response: Response; data: any }> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      await throttleOrsRequests();
      const response = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
      const data = await response.json().catch(() => ({}));
      if ((response.status === 429 || response.status >= 500) && attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
        continue;
      }
      return { response, data };
    } catch (error) {
      lastError = error;
      if (attempt === retries) break;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('OpenRouteService is unavailable.');
}

const responseErrorCode = (data: any): number | null => {
  const value = data?.error?.code ?? data?.code;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const isNoRoutablePoint = (response: Response, data: any) =>
  responseErrorCode(data) === 2010 || /no routable point/i.test(String(data?.error?.message || data?.message || ''));

const isAlternativeRouteError = (response: Response, data: any) =>
  response.status >= 400 && /alternative|share_factor|weight_factor|target_count/i.test(String(data?.error?.message || data?.message || ''));

async function requestDirections(body: Record<string, unknown>) {
  if (!config.orsApiKey) throw new Error('OpenRouteService is not configured.');
  return requestJson(`${getApiBase()}/v2/directions/driving-car/geojson`, {
    method: 'POST',
    headers: { Authorization: config.orsApiKey, 'Content-Type': 'application/json', Accept: 'application/geo+json, application/json' },
    body: JSON.stringify(body),
  });
}

export async function getShortestRoute(pickup: RoutePreviewPoint, destination: RoutePreviewPoint): Promise<ShortestRoutePreview> {
  if (!isValidPoint(pickup) || !isValidPoint(destination)) throw new Error('Valid pickup and destination coordinates are required.');

  const cacheKey = `${pickup.longitude.toFixed(5)},${pickup.latitude.toFixed(5)}:${destination.longitude.toFixed(5)},${destination.latitude.toFixed(5)}`;
  const cached = routeCache.get(cacheKey);
  if (cached) return cached;

  const coordinates = [
    [pickup.longitude, pickup.latitude],
    [destination.longitude, destination.latitude],
  ];
  const body: Record<string, unknown> = { coordinates, preference: 'shortest', instructions: false };
  const directResponse = await requestDirections(body);
  if (!directResponse.response.ok) throw new Error(`OpenRouteService direct route returned HTTP ${directResponse.response.status}.`);
  const toCandidates = (features: any[]) => features.filter((feature) => feature?.geometry?.type === 'LineString'
    && Array.isArray(feature.geometry.coordinates) && feature.geometry.coordinates.length >= 2
    && Number.isFinite(Number(feature?.properties?.summary?.distance))
    && Number.isFinite(Number(feature?.properties?.summary?.duration)))
    .map((feature) => ({
      routeId: '',
      geometry: feature.geometry,
      distanceKm: Number((Number(feature.properties.summary.distance) / 1000).toFixed(2)),
      durationSeconds: Number(feature.properties.summary.duration),
    }));
  let candidates = toCandidates(Array.isArray(directResponse.data?.features) ? directResponse.data.features : []);
  if (!candidates.length) throw new Error('OpenRouteService returned no valid direct road geometry.');
  const primaryKm = Math.min(...candidates.map((route) => route.distanceKm));
  let alternativesUnavailableReason: string | undefined;
  if (primaryKm <= 100) {
    const alternativeResponse = await requestDirections({ ...body, alternative_routes: { target_count: 3, share_factor: 0.6, weight_factor: 1.4 } });
    if (alternativeResponse.response.ok) {
      const returned = toCandidates(Array.isArray(alternativeResponse.data?.features) ? alternativeResponse.data.features : []);
      if (returned.length) candidates = returned;
      else alternativesUnavailableReason = 'OpenRouteService returned no additional valid alternatives.';
    } else if (isAlternativeRouteError(alternativeResponse.response, alternativeResponse.data)) {
      alternativesUnavailableReason = 'OpenRouteService does not support alternatives for this route.';
    } else {
      alternativesUnavailableReason = `Alternative routes unavailable (HTTP ${alternativeResponse.response.status}); the verified direct route is shown.`;
    }
  } else {
    alternativesUnavailableReason = 'Native OpenRouteService alternatives are limited to routes up to 100 km; the verified direct route is shown.';
  }
  candidates = candidates.sort((a, b) => a.distanceKm - b.distanceKm).map((route, index) => ({ ...route, routeId: `ors-route-${index + 1}` }));
  const shortest = candidates[0];
  const result: ShortestRoutePreview = {
    geometry: shortest.geometry,
    distanceKm: shortest.distanceKm,
    durationSeconds: shortest.durationSeconds,
    routeType: 'road',
    alternatives: candidates,
    alternativesAvailable: candidates.length > 1,
    alternativesUnavailableReason: candidates.length > 1 ? undefined : alternativesUnavailableReason || 'OpenRouteService returned only one route.',
  };
  routeCache.set(cacheKey, result);
  return result;
}

export async function geocodeMandi(name: string, district: string, state: string): Promise<{ latitude: number; longitude: number }> {
  if (!config.orsApiKey) throw new Error('Location of this mandi is not available.');
  const cacheKey = [name, district, state].map((part) => part.trim().toLocaleLowerCase()).join('|');
  const cached = geocodeCache.get(cacheKey);
  if (cached) return cached;
  const query = new URLSearchParams({
    text: [name, district, state, 'India'].filter(Boolean).join(', '),
    'boundary.country': 'IN',
    size: '1',
  });
  try {
    const geocodeBase = config.orsGeocodeBaseUrl.replace(/\/$/, '');
    const { response, data } = await requestJson(`${geocodeBase}/search?${query.toString()}`, {
      method: 'GET',
      headers: { Authorization: config.orsApiKey, Accept: 'application/geo+json, application/json' },
    });
    const geometryCoordinates = data?.features?.[0]?.geometry?.coordinates;
    const longitude = Number(geometryCoordinates?.[0]);
    const latitude = Number(geometryCoordinates?.[1]);
    if (!response.ok || !Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
      throw new Error('Geocoding returned no valid coordinates.');
    }
    const coordinates = { latitude, longitude };
    geocodeCache.set(cacheKey, coordinates);
    return coordinates;
  } catch {
    throw new Error('Location of this mandi is not available.');
  }
}

export async function reverseGeocodePoint(point: RoutePreviewPoint): Promise<string | null> {
  if (!config.orsApiKey || !isValidPoint(point)) return null;
  const query = new URLSearchParams({
    'point.lat': String(point.latitude),
    'point.lon': String(point.longitude),
    'boundary.country': 'IN',
    size: '1',
  });
  try {
    const geocodeBase = config.orsGeocodeBaseUrl.replace(/\/$/, '');
    const { response, data } = await requestJson(`${geocodeBase}/reverse?${query.toString()}`, {
      method: 'GET',
      headers: { Authorization: config.orsApiKey, Accept: 'application/geo+json, application/json' },
    });
    if (!response.ok) return null;
    const properties = data?.features?.[0]?.properties;
    const label = String(properties?.label || properties?.name || '').trim();
    return label || null;
  } catch {
    return null;
  }
}
