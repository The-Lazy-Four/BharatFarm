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

const straightDistanceKm = (from: RoutePreviewPoint, to: RoutePreviewPoint) => {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = radians(to.latitude - from.latitude);
  const dLng = radians(to.longitude - from.longitude);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(radians(from.latitude)) * Math.cos(radians(to.latitude)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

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
  const includeAlternatives = straightDistanceKm(pickup, destination) <= 100;
  const baseBody: Record<string, unknown> = {
    coordinates,
    preference: 'shortest',
    instructions: false,
    ...(includeAlternatives ? { alternative_routes: { target_count: 3, share_factor: 0.6, weight_factor: 1.4 } } : {}),
  };

  try {
    let { response, data } = await requestDirections(baseBody);
    if (isNoRoutablePoint(response, data)) {
      ({ response, data } = await requestDirections({ ...baseBody, radiuses: [1000, 1000] }));
      if (!response.ok && includeAlternatives && isAlternativeRouteError(response, data)) {
        const noAlternatives = { ...baseBody };
        delete noAlternatives.alternative_routes;
        ({ response, data } = await requestDirections({ ...noAlternatives, radiuses: [1000, 1000] }));
      }
    } else if (!response.ok && includeAlternatives && isAlternativeRouteError(response, data)) {
      const noAlternatives = { ...baseBody };
      delete noAlternatives.alternative_routes;
      ({ response, data } = await requestDirections(noAlternatives));
      if (isNoRoutablePoint(response, data)) {
        ({ response, data } = await requestDirections({ ...noAlternatives, radiuses: [1000, 1000] }));
      }
    } else if (!response.ok) {
      if (response.status === 429 || response.status >= 500) {
        throw new Error(`OpenRouteService returned HTTP ${response.status}.`);
      }
      ({ response, data } = await requestDirections(baseBody));
      if (isNoRoutablePoint(response, data)) {
        ({ response, data } = await requestDirections({ ...baseBody, radiuses: [1000, 1000] }));
      }
    }

    if (!response.ok) throw new Error(`OpenRouteService returned HTTP ${response.status}.`);
    const features = Array.isArray(data?.features) ? data.features : [];
    const shortest = features
      .filter((feature: any) => feature?.geometry && typeof feature?.properties?.summary?.distance === 'number'
        && Number.isFinite(feature.properties.summary.distance))
      .sort((a: any, b: any) => Number(a.properties.summary.distance) - Number(b.properties.summary.distance))[0];
    if (!shortest) throw new Error('OpenRouteService returned no usable road route.');
    const result: ShortestRoutePreview = {
      geometry: shortest.geometry,
      distanceKm: Number((Number(shortest.properties.summary.distance) / 1000).toFixed(2)),
      durationSeconds: typeof shortest.properties.summary.duration === 'number' && Number.isFinite(shortest.properties.summary.duration)
        ? shortest.properties.summary.duration
        : null,
      routeType: 'road',
    };
    routeCache.set(cacheKey, result);
    return result;
  } catch (error: any) {
    const message = Number(/HTTP (\d+)/.exec(String(error?.message || ''))?.[1]) === 429
      ? 'OpenRouteService is busy (rate limit). Showing straight-line distance'
      : 'Showing straight-line distance';
    const result: ShortestRoutePreview = {
      geometry: { type: 'LineString', coordinates },
      distanceKm: Number(straightDistanceKm(pickup, destination).toFixed(2)),
      durationSeconds: null,
      routeType: 'straight-line',
      message,
    };
    return result;
  }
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
