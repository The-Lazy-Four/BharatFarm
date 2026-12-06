import { config } from '../../config/env.js';

export interface RoutePoint {
  id: string;
  label: string;
  latitude: number;
  longitude: number;
  quantityKg?: number;
  windowStart?: string;
  windowEnd?: string;
}

export type OptimizationObjective = 'distance' | 'time' | 'cost';
export type RoutingProfile = 'driving-hgv' | 'driving-car';

export interface RoadMatrix {
  distancesKm: (number | null)[][];
  durationsMin: (number | null)[][];
  provider: string;
  profile?: RoutingProfile;
}

export interface DirectionsResult {
  distanceKm: number;
  durationMin: number;
  geometry?: unknown;
  provider: string;
  profile: RoutingProfile;
}

export interface RouteAlternative extends DirectionsResult {
  routeId: string;
}

export interface OptimizedRouteResult {
  status: 'OPTIMIZED' | 'INFEASIBLE' | 'MANUAL_REVIEW' | 'FAILED';
  optimizer: 'ortools' | 'heuristic-fallback';
  objective: OptimizationObjective;
  orderedStops: RoutePoint[];
  destination: RoutePoint;
  totalDistanceKm: number | null;
  estimatedDurationMin: number | null;
  estimatedRouteCostInr: number | null;
  provider: string;
  reason?: string;
}

export interface IRoadRoutingProvider {
  readonly name: string;
  fetchMatrix(points: RoutePoint[], profile?: RoutingProfile): Promise<RoadMatrix>;
  fetchDirections(points: RoutePoint[], profile?: RoutingProfile): Promise<DirectionsResult>;
  fetchDirectionsAlternatives?(points: RoutePoint[], profile?: RoutingProfile): Promise<RouteAlternative[]>;
}

// ============================================================================
// Rate Limiter (40 req/min for ORS free plan) & Exponential Backoff
// ============================================================================
const requestTimestamps: number[] = [];
const MAX_REQ_PER_MIN = 40;

async function throttlePerMinute(): Promise<void> {
  const now = Date.now();
  while (requestTimestamps.length > 0 && now - requestTimestamps[0] > 60_000) {
    requestTimestamps.shift();
  }
  if (requestTimestamps.length >= MAX_REQ_PER_MIN) {
    const waitMs = 60_000 - (now - requestTimestamps[0]) + 50;
    await new Promise((r) => setTimeout(r, waitMs));
  }
  requestTimestamps.push(Date.now());
}

async function fetchWithRetry(url: string, init: RequestInit, retries = 2): Promise<Response> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    await throttlePerMinute();
    const res = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(config.osrmTimeoutMs)
    });
    if (res.status === 403) {
      throw new Error('Routing unavailable: provider returned 403 Forbidden (check API key or quota).');
    }
    if (res.status === 429 || res.status >= 500) {
      if (attempt === retries) {
        throw new Error(`Routing unavailable: provider returned HTTP ${res.status} after ${retries + 1} attempts.`);
      }
      const backoffMs = 500 * Math.pow(2, attempt);
      await new Promise((r) => setTimeout(r, backoffMs));
      continue;
    }
    return res;
  }
  throw new Error('Routing unavailable: exhausted retries.');
}

function getOrsBaseUrl(): string {
  const configured = config.orsBaseUrl.trim().replace(/\/$/, '');
  try {
    const parsed = new URL(configured);
    // The legacy ORS host was shut down in November 2026. Normalize old
    // deployment settings (and the old Playground's extra /heigit segment).
    if (parsed.hostname === 'api.openrouteservice.org') {
      parsed.hostname = 'api.heigit.org';
      parsed.pathname = '/openrouteservice';
    } else if (parsed.hostname === 'api.heigit.org') {
      const path = parsed.pathname.replace(/\/+$/, '').replace(/^\/heigit(?=\/)/, '');
      parsed.pathname = path === '' || path === '/' ? '/openrouteservice' : path;
    }
    return parsed.toString().replace(/\/$/, '');
  } catch {
    return configured;
  }
}

async function orsFailureDetail(response: Response): Promise<string> {
  try {
    const data = await response.clone().json() as { error?: { message?: string; code?: number }; message?: string };
    const message = data.error?.message || data.message;
    return message ? ` (${String(message).slice(0, 240)})` : '';
  } catch {
    return '';
  }
}

// ============================================================================
// In-Memory Route/Matrix Cache (keyed by coordinates + profile)
// ============================================================================
const matrixCache = new Map<string, RoadMatrix>();
const directionsCache = new Map<string, DirectionsResult>();
const alternativesCache = new Map<string, RouteAlternative[]>();

function buildCacheKey(points: RoutePoint[], profile: string): string {
  return `${profile}:${points.map((p) => `${p.longitude.toFixed(5)},${p.latitude.toFixed(5)}`).join(';')}`;
}

function validatePoints(points: RoutePoint[], minPoints = 2): void {
  if (points.length < minPoints) {
    throw new Error(`At least ${minPoints} points are required for routing.`);
  }
  for (const p of points) {
    if (
      typeof p.latitude !== 'number' ||
      typeof p.longitude !== 'number' ||
      Number.isNaN(p.latitude) ||
      Number.isNaN(p.longitude) ||
      p.latitude < -90 ||
      p.latitude > 90 ||
      p.longitude < -180 ||
      p.longitude > 180
    ) {
      throw new Error(`Invalid or missing coordinates for point ${p.id} (${p.label}).`);
    }
  }
}

// ============================================================================
// OpenRouteService (ORS) Provider
// ============================================================================
export class OrsRoutingProvider implements IRoadRoutingProvider {
  readonly name = 'openrouteservice';

  private getHeaders(): Record<string, string> {
    if (!config.orsApiKey) {
      throw new Error('Routing unavailable: ORS_API_KEY is not configured.');
    }
    return {
      Authorization: config.orsApiKey,
      'Content-Type': 'application/json',
      Accept: 'application/json, application/geo+json'
    };
  }

  async fetchMatrix(points: RoutePoint[], profile: RoutingProfile = 'driving-hgv'): Promise<RoadMatrix> {
    validatePoints(points, 2);
    const key = buildCacheKey(points, `ors-matrix-${profile}`);
    const cached = matrixCache.get(key);
    if (cached) return cached;

    const baseUrl = getOrsBaseUrl();
    const locations = points.map((p) => [p.longitude, p.latitude]);

    const res = await fetchWithRetry(`${baseUrl}/v2/matrix/${profile}`, {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify({ locations, metrics: ['distance', 'duration'], units: 'm' })
    });

    if (!res.ok) {
      if (profile === 'driving-hgv') {
        return this.fetchMatrix(points, 'driving-car');
      }
      throw new Error(`Routing unavailable: ORS Matrix returned HTTP ${res.status}${await orsFailureDetail(res)}`);
    }

    const data = (await res.json()) as {
      distances?: (number | null)[][];
      durations?: (number | null)[][];
    };

    if (!Array.isArray(data.distances) || !Array.isArray(data.durations)) {
      throw new Error('Routing unavailable: ORS Matrix returned invalid payload.');
    }

    const result: RoadMatrix = {
      distancesKm: data.distances.map((row) =>
        row.map((d) => (d === null || d === undefined ? null : d / 1000))
      ),
      durationsMin: data.durations.map((row) =>
        row.map((t) => (t === null || t === undefined ? null : t / 60))
      ),
      provider: this.name,
      profile
    };

    matrixCache.set(key, result);
    return result;
  }

  async fetchDirections(points: RoutePoint[], profile: RoutingProfile = 'driving-hgv'): Promise<DirectionsResult> {
    validatePoints(points, 2);
    const key = buildCacheKey(points, `ors-dir-${profile}`);
    const cached = directionsCache.get(key);
    if (cached) return cached;

    const baseUrl = getOrsBaseUrl();
    const coordinates = points.map((p) => [p.longitude, p.latitude]);

    const res = await fetchWithRetry(`${baseUrl}/v2/directions/${profile}/geojson`, {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify({ coordinates })
    });

    if (!res.ok) {
      if (profile === 'driving-hgv') {
        return this.fetchDirections(points, 'driving-car');
      }
      throw new Error(`Routing unavailable: ORS Directions returned HTTP ${res.status}${await orsFailureDetail(res)}`);
    }

    const data = (await res.json()) as {
      features?: Array<{
        geometry?: unknown;
        properties?: { summary?: { distance?: number; duration?: number } };
      }>;
    };

    const summary = data.features?.[0]?.properties?.summary;
    if (!summary || typeof summary.distance !== 'number' || typeof summary.duration !== 'number') {
      throw new Error('Routing unavailable: ORS Directions returned invalid summary.');
    }

    const result: DirectionsResult = {
      distanceKm: summary.distance / 1000,
      durationMin: summary.duration / 60,
      geometry: data.features?.[0]?.geometry,
      provider: this.name,
      profile
    };

    directionsCache.set(key, result);
    return result;
  }

  async fetchDirectionsAlternatives(points: RoutePoint[], profile: RoutingProfile = 'driving-hgv'): Promise<RouteAlternative[]> {
    validatePoints(points, 2);
    const key = buildCacheKey(points, `ors-alternatives-${profile}`);
    const cached = alternativesCache.get(key);
    if (cached) return cached;
    const baseUrl = getOrsBaseUrl();
    const coordinates = points.map((point) => [point.longitude, point.latitude]);
    const res = await fetchWithRetry(`${baseUrl}/v2/directions/${profile}/geojson`, {
      method: 'POST', headers: this.getHeaders(),
      body: JSON.stringify({ coordinates, alternative_routes: { target_count: 3, weight_factor: 1.6, share_factor: 0.6 } }),
    });
    if (!res.ok) {
      if (profile === 'driving-hgv') return this.fetchDirectionsAlternatives(points, 'driving-car');
      throw new Error(`Routing unavailable: ORS alternative routes returned HTTP ${res.status}${await orsFailureDetail(res)}`);
    }
    const data = await res.json() as { features?: Array<{ geometry?: unknown; properties?: { summary?: { distance?: number; duration?: number } } }> };
    const routes = (data.features ?? []).flatMap((feature, index) => {
      const distance = feature.properties?.summary?.distance;
      const duration = feature.properties?.summary?.duration;
      if (typeof distance !== 'number' || typeof duration !== 'number' || !feature.geometry) return [];
      return [{
        routeId: `ors-${index + 1}`,
        distanceKm: Number((distance / 1000).toFixed(2)),
        durationMin: Number((duration / 60).toFixed(1)),
        geometry: feature.geometry,
        provider: this.name,
        profile,
      }];
    }).sort((a, b) => a.distanceKm - b.distanceKm);
    if (!routes.length) throw new Error('Routing unavailable: ORS returned no valid route alternatives.');
    alternativesCache.set(key, routes);
    return routes;
  }
}

// ============================================================================
// OSRM Provider (Fallback)
// ============================================================================
export class OsrmRoutingProvider implements IRoadRoutingProvider {
  readonly name = 'osrm';

  async fetchMatrix(points: RoutePoint[]): Promise<RoadMatrix> {
    validatePoints(points, 2);
    const key = buildCacheKey(points, 'osrm-matrix');
    const cached = matrixCache.get(key);
    if (cached) return cached;

    const coords = points.map((p) => `${p.longitude},${p.latitude}`).join(';');
    const url = `${config.osrmBaseUrl.replace(/\/$/, '')}/table/v1/driving/${coords}?annotations=distance,duration`;

    const res = await fetchWithRetry(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) {
      throw new Error(`Routing unavailable: OSRM returned HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      code?: string;
      distances?: (number | null)[][];
      durations?: (number | null)[][];
    };

    if (data.code !== 'Ok' || !Array.isArray(data.distances) || !Array.isArray(data.durations)) {
      throw new Error(`Routing unavailable: OSRM returned invalid response (${data.code ?? 'unknown'})`);
    }

    const result: RoadMatrix = {
      distancesKm: data.distances.map((row) =>
        row.map((d) => (d === null || d === undefined ? null : Number((d / 1000).toFixed(2))))
      ),
      durationsMin: data.durations.map((row) =>
        row.map((t) => (t === null || t === undefined ? null : Number((t / 60).toFixed(1))))
      ),
      provider: config.osrmBaseUrl
    };

    matrixCache.set(key, result);
    return result;
  }

  async fetchDirections(points: RoutePoint[]): Promise<DirectionsResult> {
    validatePoints(points, 2);
    const coords = points.map((p) => `${p.longitude},${p.latitude}`).join(';');
    const url = `${config.osrmBaseUrl.replace(/\/$/, '')}/route/v1/driving/${coords}?overview=full&geometries=geojson`;
    const res = await fetchWithRetry(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) {
      throw new Error(`Routing unavailable: OSRM Directions returned HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      code?: string;
      routes?: Array<{ distance: number; duration: number; geometry?: unknown }>;
    };
    const route = data.routes?.[0];
    if (data.code !== 'Ok' || !route) {
      throw new Error('Routing unavailable: OSRM Directions returned no route.');
    }
    return {
      distanceKm: Number((route.distance / 1000).toFixed(2)),
      durationMin: Number((route.duration / 60).toFixed(1)),
      geometry: route.geometry,
      provider: config.osrmBaseUrl,
      profile: 'driving-car'
    };
  }

  async fetchDirectionsAlternatives(points: RoutePoint[]): Promise<RouteAlternative[]> {
    validatePoints(points, 2);
    const key = buildCacheKey(points, 'osrm-directions-alternatives');
    const cached = alternativesCache.get(key);
    if (cached) return cached;
    const coords = points.map((point) => `${point.longitude},${point.latitude}`).join(';');
    const url = `${config.osrmBaseUrl.replace(/\/$/, '')}/route/v1/driving/${coords}?overview=full&geometries=geojson&alternatives=3`;
    const res = await fetchWithRetry(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`Routing unavailable: OSRM alternative routes returned HTTP ${res.status}`);
    const data = await res.json() as { code?: string; routes?: Array<{ distance: number; duration: number; geometry?: unknown }> };
    const routes = (data.routes ?? []).flatMap((route, index) => {
      if (!Number.isFinite(route.distance) || !Number.isFinite(route.duration) || !route.geometry) return [];
      return [{
        routeId: `osrm-${index + 1}`,
        distanceKm: Number((route.distance / 1000).toFixed(2)),
        durationMin: Number((route.duration / 60).toFixed(1)),
        geometry: route.geometry,
        provider: this.name,
        profile: 'driving-car' as RoutingProfile,
      }];
    }).sort((a, b) => a.distanceKm - b.distanceKm);
    if (data.code !== 'Ok' || !routes.length) throw new Error('Routing unavailable: OSRM returned no valid road routes.');
    alternativesCache.set(key, routes);
    return routes;
  }
}

export class RoadRoutingService {
  static getProvider(): IRoadRoutingProvider {
    if (config.routingProvider === 'ors' && config.orsApiKey) {
      return new OrsRoutingProvider();
    }
    return new OsrmRoutingProvider();
  }

  static async fetchRoadMatrix(points: RoutePoint[], profile: RoutingProfile = 'driving-hgv'): Promise<RoadMatrix> {
    return this.getProvider().fetchMatrix(points, profile);
  }

  static async fetchDirections(points: RoutePoint[], profile: RoutingProfile = 'driving-hgv'): Promise<DirectionsResult> {
    return this.getProvider().fetchDirections(points, profile);
  }

  static async fetchDirectionsAlternatives(points: RoutePoint[], profile: RoutingProfile = 'driving-hgv'): Promise<RouteAlternative[]> {
    const provider = this.getProvider();
    if (provider.fetchDirectionsAlternatives) return provider.fetchDirectionsAlternatives(points, profile);
    const route = await provider.fetchDirections(points, profile);
    return [{ ...route, routeId: `${route.provider}-1` }];
  }

  static optimizeMultiStopRoute(params: {
    pickupStops: RoutePoint[];
    destination: RoutePoint;
    vehicleCapacityKg: number;
    objective?: OptimizationObjective;
    costPerKmInr?: number;
    matrix: RoadMatrix;
  }): OptimizedRouteResult {
    const { pickupStops, destination, vehicleCapacityKg, matrix } = params;
    const objective: OptimizationObjective = params.objective ?? 'distance';
    const costPerKm = params.costPerKmInr ?? 15;

    if (pickupStops.length === 0) {
      return {
        status: 'INFEASIBLE',
        optimizer: 'heuristic-fallback',
        objective,
        orderedStops: [],
        destination,
        totalDistanceKm: null,
        estimatedDurationMin: null,
        estimatedRouteCostInr: null,
        provider: matrix.provider,
        reason: 'No pickup stops provided.'
      };
    }

    const totalLoadKg = pickupStops.reduce((sum, s) => sum + (s.quantityKg ?? 0), 0);
    if (totalLoadKg > vehicleCapacityKg) {
      return {
        status: 'INFEASIBLE',
        optimizer: 'heuristic-fallback',
        objective,
        orderedStops: [],
        destination,
        totalDistanceKm: null,
        estimatedDurationMin: null,
        estimatedRouteCostInr: null,
        provider: matrix.provider,
        reason: `Total load (${totalLoadKg} kg) exceeds vehicle capacity (${vehicleCapacityKg} kg).`
      };
    }

    const destIdx = pickupStops.length;
    for (let i = 0; i < pickupStops.length; i++) {
      if (matrix.distancesKm[i]?.[destIdx] === null || matrix.durationsMin[i]?.[destIdx] === null) {
        return {
          status: 'MANUAL_REVIEW',
          optimizer: 'heuristic-fallback',
          objective,
          orderedStops: [],
          destination,
          totalDistanceKm: null,
          estimatedDurationMin: null,
          estimatedRouteCostInr: null,
          provider: matrix.provider,
          reason: `Unreachable road segment between ${pickupStops[i].label} and ${destination.label}.`
        };
      }
    }

    const scoreEdge = (fromIdx: number, toIdx: number): number | null => {
      const dist = matrix.distancesKm[fromIdx]?.[toIdx];
      const dur = matrix.durationsMin[fromIdx]?.[toIdx];
      if (dist === null || dist === undefined || dur === null || dur === undefined) return null;
      if (objective === 'time') return dur;
      if (objective === 'cost') return dist * costPerKm;
      return dist;
    };

    let bestOrder: number[] | null = null;
    let bestScore = Infinity;

    for (let start = 0; start < pickupStops.length; start++) {
      const visited = new Set<number>([start]);
      const order = [start];
      let current = start;
      let totalScore = 0;
      let feasible = true;

      while (visited.size < pickupStops.length) {
        let nextIdx = -1;
        let nextBest = Infinity;
        for (let cand = 0; cand < pickupStops.length; cand++) {
          if (visited.has(cand)) continue;
          const edge = scoreEdge(current, cand);
          if (edge !== null && edge < nextBest) {
            nextBest = edge;
            nextIdx = cand;
          }
        }
        if (nextIdx === -1) {
          feasible = false;
          break;
        }
        visited.add(nextIdx);
        order.push(nextIdx);
        totalScore += nextBest;
        current = nextIdx;
      }

      if (!feasible) continue;
      const toDest = scoreEdge(current, destIdx);
      if (toDest === null) continue;
      totalScore += toDest;

      if (totalScore < bestScore) {
        bestScore = totalScore;
        bestOrder = order;
      }
    }

    if (!bestOrder) {
      return {
        status: 'INFEASIBLE',
        optimizer: 'heuristic-fallback',
        objective,
        orderedStops: [],
        destination,
        totalDistanceKm: null,
        estimatedDurationMin: null,
        estimatedRouteCostInr: null,
        provider: matrix.provider,
        reason: 'No connected road path found across all pickup stops to destination.'
      };
    }

    let totalDistanceKm = 0;
    let estimatedDurationMin = 0;
    for (let i = 0; i < bestOrder.length - 1; i++) {
      totalDistanceKm += matrix.distancesKm[bestOrder[i]][bestOrder[i + 1]] ?? 0;
      estimatedDurationMin += matrix.durationsMin[bestOrder[i]][bestOrder[i + 1]] ?? 0;
    }
    const lastStop = bestOrder[bestOrder.length - 1];
    totalDistanceKm += matrix.distancesKm[lastStop][destIdx] ?? 0;
    estimatedDurationMin += matrix.durationsMin[lastStop][destIdx] ?? 0;

    return {
      status: 'OPTIMIZED',
      optimizer: 'heuristic-fallback',
      objective,
      orderedStops: bestOrder.map((idx) => pickupStops[idx]),
      destination,
      totalDistanceKm: Number(totalDistanceKm.toFixed(2)),
      estimatedDurationMin: Math.round(estimatedDurationMin),
      estimatedRouteCostInr: Number((totalDistanceKm * costPerKm).toFixed(2)),
      provider: matrix.provider
    };
  }

  static async optimizeWithOrToolsOrFallback(params: {
    pickupStops: RoutePoint[];
    destination: RoutePoint;
    vehicleCapacityKg: number;
    objective?: OptimizationObjective;
    costPerKmInr?: number;
    matrix: RoadMatrix;
  }): Promise<OptimizedRouteResult> {
    const { pickupStops, destination, vehicleCapacityKg, matrix } = params;
    const objective: OptimizationObjective = params.objective ?? 'distance';
    const costPerKm = params.costPerKmInr ?? 15;

    if (config.optimizerBaseUrl) {
      try {
        const allPoints = [...pickupStops, destination];
        const demandsKg = allPoints.map((p, idx) => (idx === allPoints.length - 1 ? 0 : p.quantityKg ?? 0));
        const res = await fetch(`${config.optimizerBaseUrl.replace(/\/$/, '')}/optimize`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            distances_km: matrix.distancesKm,
            durations_min: matrix.durationsMin,
            demands_kg: demandsKg,
            vehicle_capacity_kg: vehicleCapacityKg,
            objective,
            cost_per_km_inr: costPerKm
          }),
          signal: AbortSignal.timeout(5000)
        });
        if (res.ok) {
          const data = (await res.json()) as {
            status: 'OPTIMIZED' | 'INFEASIBLE';
            ordered_indices?: number[];
            total_distance_km?: number;
            total_duration_min?: number;
            reason?: string;
          };
          if (data.status === 'INFEASIBLE') {
            return {
              status: 'INFEASIBLE',
              optimizer: 'ortools',
              objective,
              orderedStops: [],
              destination,
              totalDistanceKm: null,
              estimatedDurationMin: null,
              estimatedRouteCostInr: null,
              provider: matrix.provider,
              reason: data.reason || 'OR-Tools marked route infeasible.'
            };
          }
          if (data.status === 'OPTIMIZED' && Array.isArray(data.ordered_indices)) {
            const pickupIndices = data.ordered_indices.filter((i) => i < pickupStops.length);
            const distKm = data.total_distance_km ?? 0;
            return {
              status: 'OPTIMIZED',
              optimizer: 'ortools',
              objective,
              orderedStops: pickupIndices.map((i) => pickupStops[i]),
              destination,
              totalDistanceKm: distKm,
              estimatedDurationMin: data.total_duration_min ? Math.round(data.total_duration_min) : null,
              estimatedRouteCostInr: Number((distKm * costPerKm).toFixed(2)),
              provider: matrix.provider
            };
          }
        }
      } catch {
        // Fall through to clearly-labeled heuristic-fallback
      }
    }

    return this.optimizeMultiStopRoute(params);
  }
}
