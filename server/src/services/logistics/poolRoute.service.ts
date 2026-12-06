import crypto from 'crypto';
import { getSupabaseAdminClient } from '../../config/supabase.js';
import { RoadRoutingService, RoutePoint, RoutingProfile } from './roadRouting.service.js';
import { logger } from '../../utils/logger.js';

export interface PersistedPoolRoute {
  poolId: string;
  provider: string;
  profile: RoutingProfile;
  status: 'READY' | 'FAILED' | 'PENDING';
  error?: string | null;
  distanceMeters: number;
  distanceKm: number;
  durationSeconds: number;
  durationMin: number;
  geometry: { type: 'LineString'; coordinates: number[][] };
  pickup: { label: string; latitude: number; longitude: number };
  destination: { label: string; latitude: number; longitude: number };
  stops: Array<{ id: string; label: string; latitude: number; longitude: number; role: 'pickup' | 'destination' }>;
  inputHash: string;
  version: number;
  generatedAt: string | null;
  cached: boolean;
}

export function computeRouteInputHash(points: RoutePoint[], profile: RoutingProfile): string {
  const canonical = `${profile}:${points.map((p) => `${p.longitude.toFixed(5)},${p.latitude.toFixed(5)}`).join(';')}`;
  return crypto.createHash('sha256').update(canonical).digest('hex').slice(0, 24);
}

async function resolvePoolDestination(db: any, pool: any): Promise<{ label: string; latitude: number; longitude: number } | null> {
  if (pool.mandi_id) {
    const { data: mandi } = await db
      .from('mandis')
      .select('name, district, state, mandi_location_id')
      .eq('id', pool.mandi_id)
      .maybeSingle();
    if (mandi?.mandi_location_id) {
      const { data: loc } = await db
        .from('mandi_locations')
        .select('market_name, district, latitude, longitude')
        .eq('mandi_id', mandi.mandi_location_id)
        .maybeSingle();
      if (loc && Number.isFinite(Number(loc.latitude)) && Number.isFinite(Number(loc.longitude))) {
        return {
          label: `${loc.market_name || mandi.name}${loc.district ? `, ${loc.district}` : ''}`,
          latitude: Number(loc.latitude),
          longitude: Number(loc.longitude),
        };
      }
    }
  }

  if (pool.destination_mandi_id) {
    const { data: loc } = await db
      .from('mandi_locations')
      .select('market_name, district, latitude, longitude')
      .eq('mandi_id', pool.destination_mandi_id)
      .maybeSingle();
    if (loc && Number.isFinite(Number(loc.latitude)) && Number.isFinite(Number(loc.longitude))) {
      return {
        label: `${loc.market_name}${loc.district ? `, ${loc.district}` : ''}`,
        latitude: Number(loc.latitude),
        longitude: Number(loc.longitude),
      };
    }
  }

  // The create-pool fallback stores the selected market label in origin_location
  // and its resolved location id separately. Resolve by that saved selection if
  // the canonical mandi relation is missing or stale.
  const selectedMarket = String(pool.origin_location?.mandi || pool.target_mandi || pool.destination_mandi || '').trim();
  const selectedDistrict = String(pool.origin_location?.district || pool.target_district || '').trim();
  const selectedState = String(pool.origin_location?.state || pool.target_state || '').trim();
  if (selectedMarket) {
    let query = db.from('mandi_locations')
      .select('market_name, district, state, latitude, longitude')
      .ilike('market_name', selectedMarket);
    if (selectedDistrict) query = query.ilike('district', selectedDistrict);
    if (selectedState) query = query.ilike('state', selectedState);
    const { data: loc } = await query.eq('verification_status', 'VERIFIED').limit(1).maybeSingle();
    if (loc && Number.isFinite(Number(loc.latitude)) && Number.isFinite(Number(loc.longitude))) {
      return {
        label: [loc.market_name || selectedMarket, loc.district || selectedDistrict, loc.state || selectedState].filter(Boolean).join(', '),
        latitude: Number(loc.latitude),
        longitude: Number(loc.longitude),
      };
    }
  }

  return null;
}

export async function getOrComputePoolRoute(
  poolId: string,
  options: { forceRefresh?: boolean; profile?: RoutingProfile } = {}
): Promise<PersistedPoolRoute> {
  const db = getSupabaseAdminClient();
  if (!db) throw new Error('Database unavailable');

  const profile: RoutingProfile = options.profile || 'driving-car';

  let { data: rawPool, error: poolErr } = await db
    .from('transport_pools')
    .select('pool_id, creator_user_id, origin_location, destination_mandi_id, mandi_id')
    .eq('pool_id', poolId)
    .maybeSingle();

  // Support legacy rows whose external identifier is stored in `id` while
  // newer rows use `pool_id`.
  if (!poolErr && !rawPool) {
    const legacy = await db.from('transport_pools')
      .select('id, creator_user_id, origin_location, destination_mandi_id, mandi_id')
      .eq('id', poolId).maybeSingle();
    if (!legacy.error && legacy.data) rawPool = { ...legacy.data, pool_id: legacy.data.id } as any;
  }
  if (!poolErr && !rawPool) {
    const byCode = await db.from('transport_pools')
      .select('pool_id, id, creator_user_id, origin_location, destination_mandi_id, mandi_id')
      .ilike('pool_code', poolId).maybeSingle();
    if (!byCode.error && byCode.data) rawPool = { ...byCode.data, pool_id: byCode.data.pool_id || byCode.data.id } as any;
  }

  if (poolErr) {
    logger.error('[poolRoute] Failed to query transport_pools', { poolId, error: poolErr.message });
    const err: any = new Error('Database error while loading pool');
    err.statusCode = 500;
    err.code = 'DB_ERROR';
    throw err;
  }

  if (!rawPool) {
    const err: any = new Error('Pool not found');
    err.statusCode = 404;
    err.code = 'NOT_FOUND';
    throw err;
  }

  // Query persisted route columns separately so missing migration columns never cause a false 404
  const { data: routeRow, error: routeColErr } = await db
    .from('transport_pools')
    .select('route_geometry, route_stops, route_distance_meters, route_duration_seconds, route_provider, route_profile, route_status, route_error, route_input_hash, route_version, route_generated_at')
    .eq('pool_id', poolId)
    .maybeSingle();

  const canPersistRouteColumns = !routeColErr;
  const pool = { ...(rawPool as any), ...((routeRow as any) || {}) };

  const origin = (pool.origin_location || {}) as Record<string, any>;
  const pickupLat = Number(origin.latitude ?? origin.lat);
  const pickupLng = Number(origin.longitude ?? origin.lng);
  const pickupLabel = String(origin.pickup_label || origin.label || 'Confirmed pickup');

  if (!Number.isFinite(pickupLat) || !Number.isFinite(pickupLng)) {
    const err: any = new Error('The pool has no confirmed pickup coordinates.');
    err.statusCode = 422;
    err.code = 'PICKUP_COORDINATES_UNAVAILABLE';
    throw err;
  }

  const destination = await resolvePoolDestination(db, pool);
  if (!destination) {
    const err: any = new Error('Verified destination coordinates are unavailable.');
    err.statusCode = 422;
    err.code = 'MANDI_COORDINATES_UNAVAILABLE';
    throw err;
  }

  const points: RoutePoint[] = [
    { id: 'pickup-0', label: pickupLabel, latitude: pickupLat, longitude: pickupLng },
    { id: 'destination', label: destination.label, latitude: destination.latitude, longitude: destination.longitude },
  ];

  const inputHash = computeRouteInputHash(points, profile);

  // Return persisted route if valid and up-to-date
  if (
    !options.forceRefresh &&
    pool.route_status === 'READY' &&
    pool.route_input_hash === inputHash &&
    pool.route_geometry &&
    typeof pool.route_distance_meters === 'number' &&
    typeof pool.route_duration_seconds === 'number'
  ) {
    return {
      poolId: pool.pool_id,
      provider: pool.route_provider || 'openrouteservice',
      profile: (pool.route_profile as RoutingProfile) || profile,
      status: 'READY',
      error: null,
      distanceMeters: pool.route_distance_meters,
      distanceKm: Number((pool.route_distance_meters / 1000).toFixed(2)),
      durationSeconds: pool.route_duration_seconds,
      durationMin: Math.max(1, Math.round(pool.route_duration_seconds / 60)),
      geometry: pool.route_geometry,
      pickup: { label: pickupLabel, latitude: pickupLat, longitude: pickupLng },
      destination,
      stops: Array.isArray(pool.route_stops) ? pool.route_stops : points.map((p, idx) => ({
        id: p.id,
        label: p.label,
        latitude: p.latitude,
        longitude: p.longitude,
        role: idx === points.length - 1 ? 'destination' : 'pickup',
      })),
      inputHash,
      version: pool.route_version || 1,
      generatedAt: pool.route_generated_at || null,
      cached: true,
    };
  }

  // Compute fresh road route from ORS (never substitute straight-line)
  try {
    const directions = await RoadRoutingService.fetchDirections(points, profile);
    const distanceMeters = Math.round(directions.distanceKm * 1000);
    const durationSeconds = Math.round(directions.durationMin * 60);
    const generatedAt = new Date().toISOString();
    const stops = points.map((p, idx) => ({
      id: p.id,
      label: p.label,
      latitude: p.latitude,
      longitude: p.longitude,
      role: (idx === points.length - 1 ? 'destination' : 'pickup') as 'pickup' | 'destination',
    }));
    const nextVersion = pool.route_input_hash && pool.route_input_hash !== inputHash
      ? (pool.route_version || 1) + 1
      : (pool.route_version || 1);

    if (canPersistRouteColumns) {
      const { error: updateErr } = await db
        .from('transport_pools')
        .update({
          route_geometry: directions.geometry,
          route_stops: stops,
          route_distance_meters: distanceMeters,
          route_duration_seconds: durationSeconds,
          route_provider: directions.provider,
          route_profile: directions.profile,
          route_status: 'READY',
          route_error: null,
          route_input_hash: inputHash,
          route_version: nextVersion,
          route_generated_at: generatedAt,
        })
        .eq('pool_id', poolId);

      if (updateErr) {
        logger.warn('[poolRoute] Failed to persist route to DB', { poolId, error: updateErr.message });
      }
    }

    return {
      poolId: pool.pool_id,
      provider: directions.provider,
      profile: directions.profile,
      status: 'READY',
      error: null,
      distanceMeters,
      distanceKm: directions.distanceKm,
      durationSeconds,
      durationMin: directions.durationMin,
      geometry: directions.geometry as { type: 'LineString'; coordinates: number[][] },
      pickup: { label: pickupLabel, latitude: pickupLat, longitude: pickupLng },
      destination,
      stops,
      inputHash,
      version: nextVersion,
      generatedAt,
      cached: false,
    };
  } catch (routeErr: any) {
    const message = routeErr?.message || 'Road routing provider unavailable.';
    if (canPersistRouteColumns) {
      await db
        .from('transport_pools')
        .update({
          route_status: 'FAILED',
          route_error: message,
          route_input_hash: inputHash,
        })
        .eq('pool_id', poolId);
    }

    const err: any = new Error(message);
    err.statusCode = 502;
    err.code = 'ROUTING_ERROR';
    throw err;
  }
}
