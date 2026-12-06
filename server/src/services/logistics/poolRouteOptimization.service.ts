import crypto from 'crypto';
import { config } from '../../config/env.js';
import { getSupabaseAdminClient } from '../../config/supabase.js';
import { buildDemoFarmerStops } from './demoFarmerRouteBuilder.service.js';
import { optimizeExactPickupOrder } from './exactPickupOptimizer.service.js';
import { OrsRoutingProvider, RoutePoint } from './roadRouting.service.js';
import { geocodeMandi, getShortestRoute } from './routePreview.service.js';
import { logger } from '../../utils/logger.js';

const HALDIA = { name: 'Haldia', district: 'Purba Medinipur', state: 'West Bengal' };
const valid = (lat: unknown, lon: unknown) => Number.isFinite(Number(lat)) && Math.abs(Number(lat)) <= 90 && Number.isFinite(Number(lon)) && Math.abs(Number(lon)) <= 180;
const orFail = (message: string, statusCode = 422, code = 'ROUTE_INPUT_INVALID') => Object.assign(new Error(message), { statusCode, code });

export interface PoolRouteOptimization {
  poolId: string;
  scenario: 'DEMO' | 'REAL' | 'DIRECT';
  demoModeEnabled: boolean;
  provider: string;
  profile: string;
  preference: 'shortest';
  generatedAt: string;
  directDistanceKm: number;
  directDurationSeconds: number | null;
  directRoutes: Array<{ routeId: string; geometry: any; distanceKm: number; durationSeconds: number | null }>;
  selectedRouteId: string;
  pooledDistanceKm: number;
  pooledDurationSeconds: number;
  addedDistanceKm: number;
  detourPercentage: number | null;
  origin: { label: string; latitude: number; longitude: number };
  destination: { id: string; label: string; latitude: number; longitude: number };
  stops: Array<RoutePoint & { demo: boolean; displayName: string; farmLabel?: string; crop?: string; stopOrder: number }>;
  evaluatedPermutations: number;
  optimizer: string;
  capacityKg: number;
  totalCargoKg: number;
  capacityUtilizationPct: number;
  routeGeometry: any;
  routeStatus: 'READY';
  warnings: string[];
}

const demoMode = () => process.env.POOL_ROUTE_DEMO_MODE === 'true'
  || (config.env !== 'production' && process.env.POOL_ROUTE_DEMO_MODE !== 'false');

function routeCoordsNearPoint(geometry: any, lat: number, lon: number, toleranceM = 500): boolean {
  const coords: number[][] = geometry?.type === 'LineString' ? geometry.coordinates : [];
  if (!coords.length) return false;
  const toRad = (v: number) => v * Math.PI / 180;
  for (const [x, y] of coords) {
    const dLat = toRad(y - lat); const dLon = toRad(x - lon);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat)) * Math.cos(toRad(y)) * Math.sin(dLon / 2) ** 2;
    if (6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) <= toleranceM) return true;
  }
  return false;
}

export async function buildPoolRouteOptimization(poolId: string, baseRouteId?: string): Promise<PoolRouteOptimization> {
  if (config.routingProvider !== 'ors' || !config.orsApiKey) throw orFail('OpenRouteService is not configured; no route was generated.', 503, 'ORS_NOT_CONFIGURED');
  const db = getSupabaseAdminClient();
  if (!db) throw orFail('Database unavailable; the saved pool destination cannot be verified.', 503, 'DATABASE_UNAVAILABLE');

  const { data: pool, error: poolError } = await db.from('transport_pools')
    .select('pool_id, creator_user_id, destination_mandi_id, origin_location, total_required_capacity, commodity, route_version, route_input_hash')
    .eq('pool_id', poolId).maybeSingle();
  if (poolError) throw orFail(`Could not load pool: ${poolError.message}`, 500, 'POOL_LOOKUP_FAILED');
  if (!pool) throw orFail('Pool not found.', 404, 'NOT_FOUND');

  const { data: mandi, error: mandiError } = await db.from('mandi_locations')
    .select('mandi_id, market_name, district, state, latitude, longitude, verification_status')
    .eq('mandi_id', pool.destination_mandi_id).maybeSingle();
  if (mandiError) throw orFail(`Could not load the pool destination market: ${mandiError.message}`, 500, 'DESTINATION_LOOKUP_FAILED');
  if (!mandi || mandi.verification_status !== 'VERIFIED' || !valid(mandi.latitude, mandi.longitude)) {
    throw orFail('The selected market saved with this pool has no verified coordinates. Update the pool destination before routing.', 422, 'DESTINATION_COORDINATES_UNAVAILABLE');
  }

  const originCoords = await geocodeMandi(HALDIA.name, HALDIA.district, HALDIA.state);
  if (!valid(originCoords.latitude, originCoords.longitude)) throw orFail('Haldia could not be resolved to valid coordinates.', 422, 'ORIGIN_COORDINATES_UNAVAILABLE');
  const origin: RoutePoint = { id: 'origin-haldia', label: 'Haldia', latitude: originCoords.latitude, longitude: originCoords.longitude };
  const destination: RoutePoint & { id: string } = {
    id: 'destination-mandi', label: [mandi.market_name, mandi.district, mandi.state].filter(Boolean).join(', '),
    latitude: Number(mandi.latitude), longitude: Number(mandi.longitude),
  };

  const direct = await getShortestRoute(origin, destination);
  if (direct.routeType !== 'road' || !direct.geometry?.coordinates?.length) throw orFail('ORS did not return a valid direct road route.', 502, 'DIRECT_ROUTE_UNAVAILABLE');
  const directRoutes = (direct.alternatives || []).map((route) => ({ ...route }))
    .sort((a, b) => a.distanceKm - b.distanceKm);
  if (!directRoutes.length) directRoutes.push({ routeId: 'ors-shortest', geometry: direct.geometry, distanceKm: direct.distanceKm, durationSeconds: direct.durationSeconds });
  const selected = directRoutes.find((route) => route.routeId === baseRouteId) || directRoutes[0];

  const capacityKg = Number(pool.total_required_capacity);
  if (!Number.isFinite(capacityKg) || capacityKg <= 0) throw orFail('The pool has no valid vehicle capacity.', 422, 'INVALID_VEHICLE_CAPACITY');
  const hash = crypto.createHash('sha256').update(`${poolId}:${selected.routeId}:${selected.geometry.coordinates.flat().join(',')}`).digest('hex').slice(0, 16);
  let candidateStops: Array<RoutePoint & { demo: boolean; displayName: string; farmLabel?: string; crop?: string }> = [];
  let scenario: 'DEMO' | 'REAL' | 'DIRECT' = 'DIRECT';
  let warnings: string[] = [];

  // Only explicitly confirmed, real pool members qualify as real route stops.
  const { data: members, error: membersError } = await db.from('transport_pool_members')
    .select('member_id, farmer_user_id, quantity_quintals, pickup_location, membership_status')
    .eq('pool_id', poolId).in('membership_status', ['CONFIRMED', 'ACTIVE']);
  if (membersError) logger.warn('[poolRouteOptimization] Could not load member pickup stops', { poolId, message: membersError.message });
  const realStops = (members || []).flatMap((member: any) => {
    const loc = member.pickup_location || {};
    const lat = Number(loc.latitude ?? loc.lat); const lon = Number(loc.longitude ?? loc.lng);
    const quantityKg = Number(member.quantity_quintals) * 100;
    if (!valid(lat, lon) || !Number.isFinite(quantityKg) || quantityKg <= 0) return [];
    return [{ id: String(member.member_id), label: `Farmer pickup ${String(member.member_id).slice(0, 6)}`, latitude: lat, longitude: lon, quantityKg, demo: false, displayName: 'Confirmed farmer' }];
  });
  if (realStops.length) { candidateStops = realStops; scenario = 'REAL'; }
  else if (demoMode()) {
    const generated = buildDemoFarmerStops(selected.geometry.coordinates, selected.distanceKm, capacityKg, hash);
    const matrixPoints: RoutePoint[] = [origin, ...generated, destination];
    const matrix = await new OrsRoutingProvider().fetchMatrix(matrixPoints, 'driving-car');
    const accessible = generated.filter((_stop, index) => matrix.distancesKm[0]?.[index + 1] != null
      && matrix.durationsMin[0]?.[index + 1] != null
      && matrix.distancesKm[index + 1]?.[generated.length + 1] != null
      && matrix.durationsMin[index + 1]?.[generated.length + 1] != null);
    if (accessible.length < generated.length) warnings.push(`${generated.length - accessible.length} demo pickup(s) were excluded because ORS could not verify road access.`);
    candidateStops = accessible;
    if (candidateStops.length) scenario = 'DEMO';
  }

  if (!candidateStops.length) {
    const route = await new OrsRoutingProvider().fetchDirections([origin, destination], 'driving-car');
    return {
      poolId, scenario, demoModeEnabled: demoMode(), provider: route.provider, profile: route.profile, preference: 'shortest', generatedAt: new Date().toISOString(),
      directDistanceKm: direct.distanceKm, directDurationSeconds: direct.durationSeconds,
      directRoutes, selectedRouteId: selected.routeId, pooledDistanceKm: route.distanceKm, pooledDurationSeconds: Math.round(route.durationMin * 60),
      addedDistanceKm: 0, detourPercentage: 0, origin: { label: origin.label, latitude: origin.latitude, longitude: origin.longitude },
      destination: { id: mandi.mandi_id, label: destination.label, latitude: destination.latitude, longitude: destination.longitude }, stops: [],
      evaluatedPermutations: 0, optimizer: 'not-needed', capacityKg, totalCargoKg: 0, capacityUtilizationPct: 0, routeGeometry: route.geometry, routeStatus: 'READY', warnings,
    };
  }

  const points: RoutePoint[] = [origin, ...candidateStops, destination];
  const matrix = await new OrsRoutingProvider().fetchMatrix(points, 'driving-car');
  const optimized = optimizeExactPickupOrder(origin, candidateStops, destination, matrix, capacityKg);
  if (optimized.status !== 'OPTIMIZED') throw orFail(optimized.reason || 'No feasible pickup order was found.', 422, 'PICKUP_SEQUENCE_INFEASIBLE');
  const orderedPoints = [origin, ...optimized.orderedStops, destination];
  const finalRoute = await new OrsRoutingProvider().fetchDirections(orderedPoints, 'driving-car');
  if (finalRoute.provider !== 'openrouteservice' || !finalRoute.geometry || (finalRoute.geometry as any).type !== 'LineString') {
    throw orFail('ORS did not produce a valid final multi-stop road route.', 502, 'MULTISTOP_ROUTE_UNAVAILABLE');
  }
  const geometry = finalRoute.geometry as any;
  if (!routeCoordsNearPoint(geometry, origin.latitude, origin.longitude) || !routeCoordsNearPoint(geometry, destination.latitude, destination.longitude)) {
    throw orFail('ORS route geometry does not connect the selected origin and destination.', 502, 'MULTISTOP_ROUTE_INVALID');
  }
  for (const stop of optimized.orderedStops) {
    if (!routeCoordsNearPoint(geometry, stop.latitude, stop.longitude, 1000)) throw orFail(`ORS route did not pass the required pickup ${stop.label}.`, 502, 'PICKUP_OMITTED');
  }
  const totalCargoKg = candidateStops.reduce((sum, stop) => sum + Number(stop.quantityKg || 0), 0);
  if (totalCargoKg > capacityKg) throw orFail('Pickup cargo exceeds vehicle capacity.', 422, 'CAPACITY_EXCEEDED');
  const addedDistanceKm = Number((finalRoute.distanceKm - direct.distanceKm).toFixed(2));
  const detourPercentage = direct.distanceKm > 0 ? Number((addedDistanceKm / direct.distanceKm * 100).toFixed(1)) : null;
  const stops = optimized.orderedStops.map((stop, index) => ({ ...stop, demo: Boolean((stop as any).demo), displayName: (stop as any).displayName || stop.label, stopOrder: index + 1 }));
  const result: PoolRouteOptimization = {
    poolId, scenario, demoModeEnabled: demoMode(), provider: finalRoute.provider, profile: finalRoute.profile, preference: 'shortest', generatedAt: new Date().toISOString(),
    directDistanceKm: direct.distanceKm, directDurationSeconds: direct.durationSeconds, directRoutes, selectedRouteId: selected.routeId,
    pooledDistanceKm: finalRoute.distanceKm, pooledDurationSeconds: Math.round(finalRoute.durationMin * 60), addedDistanceKm, detourPercentage,
    origin: { label: origin.label, latitude: origin.latitude, longitude: origin.longitude },
    destination: { id: mandi.mandi_id, label: destination.label, latitude: destination.latitude, longitude: destination.longitude },
    stops, evaluatedPermutations: optimized.evaluatedPermutations, optimizer: 'exact-permutation-road-matrix', capacityKg, totalCargoKg,
    capacityUtilizationPct: Number((totalCargoKg / capacityKg * 100).toFixed(1)), routeGeometry: geometry, routeStatus: 'READY', warnings,
  };

  const inputHash = crypto.createHash('sha256').update(JSON.stringify({ origin, destination, stops, profile: finalRoute.profile, routeId: selected.routeId })).digest('hex');
  const { error: saveError } = await db.from('transport_pools').update({
    route_geometry: geometry,
    route_stops: [origin, ...stops, destination],
    route_distance_meters: Math.round(finalRoute.distanceKm * 1000),
    route_duration_seconds: Math.round(finalRoute.durationMin * 60),
    route_provider: finalRoute.provider,
    route_profile: finalRoute.profile,
    route_status: 'READY',
    route_error: null,
    route_input_hash: inputHash,
    route_version: Number(pool.route_version || 1) + (pool.route_input_hash && pool.route_input_hash !== inputHash ? 1 : 0),
    route_generated_at: result.generatedAt,
    route_summary: { ...result, routeGeometry: undefined },
  }).eq('pool_id', poolId);
  if (saveError) throw orFail(`The route was generated but could not be saved: ${saveError.message}`, 500, 'ROUTE_PERSISTENCE_FAILED');
  return result;
}
