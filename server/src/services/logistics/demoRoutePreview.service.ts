import crypto from 'crypto';
import { config } from '../../config/env.js';
import { buildDemoFarmerStops } from './demoFarmerRouteBuilder.service.js';
import { optimizeExactPickupOrder } from './exactPickupOptimizer.service.js';
import { OrsRoutingProvider, RoutePoint } from './roadRouting.service.js';
import { getShortestRoute } from './routePreview.service.js';

const demoModeEnabled = () => process.env.POOL_ROUTE_DEMO_MODE === 'true'
  || (config.env !== 'production' && process.env.POOL_ROUTE_DEMO_MODE !== 'false');
const fail = (message: string, statusCode = 502, code = 'DEMO_ROUTE_PREVIEW_FAILED') => Object.assign(new Error(message), { statusCode, code });

function metersBetween(a: number[], b: number[]): number {
  const radians = (value: number) => value * Math.PI / 180;
  const dLat = radians(b[1] - a[1]); const dLon = radians(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a[1])) * Math.cos(radians(b[1])) * Math.sin(dLon / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function followsWaypoints(geometry: any, points: RoutePoint[], toleranceMeters = 1000): boolean {
  const coordinates: number[][] = geometry?.type === 'LineString' ? geometry.coordinates : [];
  if (coordinates.length < 2) return false;
  let previous = -1;
  for (const point of points) {
    let chosen = -1; let best = Infinity;
    for (let i = previous + 1; i < coordinates.length; i += 1) {
      const distance = metersBetween(coordinates[i], [point.longitude, point.latitude]);
      if (distance < best) { best = distance; chosen = i; }
    }
    if (chosen < 0 || best > toleranceMeters) return false;
    previous = chosen;
  }
  return true;
}

function sampleGeometry(geometry: any, count = 18): number[][] {
  const coordinates: number[][] = geometry?.type === 'LineString' ? geometry.coordinates : [];
  if (coordinates.length < 2) return [];
  const cumulative = [0];
  for (let i = 1; i < coordinates.length; i += 1) cumulative.push(cumulative[i - 1] + metersBetween(coordinates[i - 1], coordinates[i]));
  const total = cumulative[cumulative.length - 1];
  if (!total) return [];
  return Array.from({ length: count }, (_, index) => {
    const target = total * index / (count - 1);
    let segment = 1;
    while (segment < cumulative.length - 1 && cumulative[segment] < target) segment += 1;
    const length = cumulative[segment] - cumulative[segment - 1];
    const fraction = length ? (target - cumulative[segment - 1]) / length : 0;
    return [
      coordinates[segment - 1][0] + (coordinates[segment][0] - coordinates[segment - 1][0]) * fraction,
      coordinates[segment - 1][1] + (coordinates[segment][1] - coordinates[segment - 1][1]) * fraction,
    ];
  });
}

function nearlySameRoute(first: any, second: any, toleranceMeters = 180): boolean {
  const a = sampleGeometry(first); const b = sampleGeometry(second);
  if (!a.length || a.length !== b.length) return false;
  const meanDistance = a.reduce((sum, point, index) => sum + metersBetween(point, b[index]), 0) / a.length;
  return meanDistance <= toleranceMeters;
}

function roadCoordinateAt(coordinates: number[][], fraction: number): number[] | null {
  if (coordinates.length < 2) return null;
  const lengths = [0];
  for (let index = 1; index < coordinates.length; index += 1) {
    lengths.push(lengths[index - 1] + metersBetween(coordinates[index - 1], coordinates[index]));
  }
  const target = lengths[lengths.length - 1] * fraction;
  let index = 1;
  while (index < lengths.length - 1 && lengths[index] < target) index += 1;
  return target - lengths[index - 1] <= lengths[index] - target ? coordinates[index - 1] : coordinates[index];
}

async function buildNearbyRoadPaths(coordinates: number[][], routeDistanceKm: number, stopCount: number): Promise<number[][][]> {
  const fractions = stopCount === 3 ? [0.18, 0.42, 0.75] : [0.17, 0.4, 0.63, 0.77];
  const provider = new OrsRoutingProvider();
  const baseSamples = sampleGeometry({ type: 'LineString', coordinates }, 100);
  const paths: number[][][] = [];
  for (const fraction of fractions) {
    const halfWindow = Math.min(0.08, Math.max(0.025, 8 / routeDistanceKm));
    const start = roadCoordinateAt(coordinates, Math.max(0, fraction - halfWindow));
    const end = roadCoordinateAt(coordinates, Math.min(1, fraction + halfWindow));
    if (!start || !end) { paths.push([]); continue; }
    try {
      const candidates = await provider.fetchDirectionsAlternatives([
        { id: 'corridor-start', label: 'Route corridor start', longitude: start[0], latitude: start[1] },
        { id: 'corridor-end', label: 'Route corridor end', longitude: end[0], latitude: end[1] },
      ], 'driving-car');
      const localStart = Math.max(0, Math.floor((fraction - halfWindow) * (baseSamples.length - 1)));
      const localEnd = Math.min(baseSamples.length, Math.ceil((fraction + halfWindow) * (baseSamples.length - 1)) + 1);
      const localBase = baseSamples.slice(localStart, localEnd);
      const distinct = candidates.flatMap((candidate) => {
        const geometry: any = candidate.geometry;
        const sampled = sampleGeometry(geometry, 18);
        if (sampled.length < 2) return [];
        const deviation = sampled.reduce((total, point) => total + Math.min(...localBase.map((basePoint) => metersBetween(point, basePoint))), 0) / sampled.length;
        return deviation >= 650 ? [{ geometry, deviation }] : [];
      }).sort((a, b) => b.deviation - a.deviation);
      paths.push(distinct[0]?.geometry.coordinates || []);
    } catch {
      // Keep this farm on the verified base route if ORS has no branch here.
      paths.push([]);
    }
  }
  return paths;
}

export async function buildDemoRoutePreview(pickup: RoutePoint, destination: RoutePoint, capacityKg: number) {
  if (config.routingProvider !== 'ors' || !config.orsApiKey) throw fail('OpenRouteService is not configured. No route was generated.', 503, 'ORS_NOT_CONFIGURED');
  if (!demoModeEnabled()) throw fail('Demo pickup routes are disabled on this server.', 403, 'DEMO_MODE_DISABLED');
  if (!Number.isFinite(capacityKg) || capacityKg <= 0) throw fail('Enter a valid vehicle capacity to preview pickup routes.', 400, 'INVALID_CAPACITY');

  const direct = await getShortestRoute(pickup, destination);
  if (direct.routeType !== 'road' || !direct.geometry?.coordinates?.length) throw fail('ORS did not return a valid direct road route.');
  const directRoute = direct.alternatives?.[0] || { routeId: 'ors-shortest', geometry: direct.geometry, distanceKm: direct.distanceKm, durationSeconds: direct.durationSeconds };
  const stopCount = directRoute.distanceKm < 120 ? 3 : 4;
  const roadBranches = await buildNearbyRoadPaths(directRoute.geometry.coordinates, directRoute.distanceKm, stopCount);
  const generated = buildDemoFarmerStops(directRoute.geometry.coordinates, directRoute.distanceKm, capacityKg, `${pickup.latitude}:${pickup.longitude}:${destination.latitude}:${destination.longitude}`, roadBranches);
  if (!generated.length) throw fail('Could not place demo pickup locations along this route. No demo route was drawn.', 422, 'NO_DEMO_STOPS');

  const matrixPoints: RoutePoint[] = [pickup, ...generated, destination];
  const matrix = await new OrsRoutingProvider().fetchMatrix(matrixPoints, 'driving-car');
  if (matrix.provider !== 'openrouteservice') throw fail('ORS road matrix was unavailable. No optimized route was claimed.');
  const accessible = generated.filter((_stop, index) => matrix.distancesKm[0]?.[index + 1] != null
    && matrix.durationsMin[0]?.[index + 1] != null
    && matrix.distancesKm[index + 1]?.[generated.length + 1] != null
    && matrix.durationsMin[index + 1]?.[generated.length + 1] != null);
  if (!accessible.length) throw fail('ORS could not verify road access to any demo pickup. No optimized route was claimed.', 422, 'NO_ACCESSIBLE_DEMO_STOPS');
  const usableMatrix = accessible.length === generated.length ? matrix : await new OrsRoutingProvider().fetchMatrix([pickup, ...accessible, destination], 'driving-car');
  const optimized = optimizeExactPickupOrder(pickup, accessible, destination, usableMatrix, capacityKg);
  if (optimized.status !== 'OPTIMIZED') throw fail(optimized.reason || 'No feasible road-connected pickup sequence was found.', 422, 'NO_FEASIBLE_SEQUENCE');

  const provider = new OrsRoutingProvider();
  const journeys: Array<any> = [];
  const warnings: string[] = [];
  for (const candidate of optimized.candidates) {
    const points = [pickup, ...candidate.orderedStops, destination];
    let directions;
    try { directions = await provider.fetchDirections(points, 'driving-car'); }
    catch (error: any) {
      if (!journeys.length) throw fail(`ORS could not generate the optimized pickup route: ${error?.message || 'Directions unavailable.'}`);
      warnings.push('ORS Directions was unavailable for one or more alternatives; only verified routes are shown.');
      break;
    }
    if (directions.provider !== 'openrouteservice' || !Number.isFinite(directions.distanceKm) || !Number.isFinite(directions.durationMin) || !followsWaypoints(directions.geometry, points)) {
      if (!journeys.length) throw fail('ORS geometry did not pass ordered pickup waypoint validation. No optimized route was claimed.');
      warnings.push('An alternative sequence was omitted because its ORS geometry failed waypoint validation.');
      continue;
    }
    if (journeys.some((journey) => nearlySameRoute(journey.geometry, directions.geometry))) {
      warnings.push('A near-identical route geometry was omitted from alternatives.');
      continue;
    }
    journeys.push({
      routeId: `journey-${crypto.createHash('sha1').update(candidate.orderedStops.map((stop) => stop.id).join('|')).digest('hex').slice(0, 10)}`,
      label: journeys.length === 0 ? 'Optimized shortest route' : `Alternative ${journeys.length}`,
      optimized: journeys.length === 0,
      orderedStops: candidate.orderedStops.map((stop, index) => ({ ...stop, stopOrder: index + 1 })),
      distanceKm: directions.distanceKm, durationSeconds: directions.durationMin * 60,
      matrixDistanceKm: candidate.distanceKm, matrixDurationMin: candidate.durationMin,
      addedDistanceKm: 0, addedDurationSeconds: 0, geometry: directions.geometry,
    });
    if (journeys.length >= 4) break;
  }
  if (!journeys.length) throw fail('ORS did not return valid geometry for any feasible pickup sequence.');
  journeys.sort((a, b) => a.matrixDistanceKm - b.matrixDistanceKm || a.matrixDurationMin - b.matrixDurationMin);
  journeys.forEach((journey, index) => {
    journey.optimized = index === 0;
    journey.label = index === 0 ? 'Optimized shortest route' : `Alternative ${index}`;
    journey.addedDistanceKm = Number((journey.distanceKm - journeys[0].distanceKm).toFixed(2));
    journey.addedDurationSeconds = journey.durationSeconds - journeys[0].durationSeconds;
  });
  const winner = journeys[0];
  return {
    ...direct,
    routeType: 'road' as const,
    geometry: winner.geometry,
    distanceKm: winner.distanceKm,
    durationSeconds: winner.durationSeconds,
    directDistanceKm: direct.distanceKm,
    journeyRoutes: journeys,
    selectedJourneyId: winner.routeId,
    demoModeEnabled: true,
    demoFarmers: winner.orderedStops.length,
    evaluatedPermutations: optimized.evaluatedPermutations,
    totalCargoKg: accessible.reduce((sum, stop) => sum + Number(stop.quantityKg || 0), 0),
    capacityKg,
    capacityUtilizationPct: Number((accessible.reduce((sum, stop) => sum + Number(stop.quantityKg || 0), 0) / capacityKg * 100).toFixed(1)),
    warnings: [...new Set(warnings)],
  };
}
