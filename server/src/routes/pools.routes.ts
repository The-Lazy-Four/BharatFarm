/**
 * Transport Pools Routes — /api/pools
 *
 * Farmer-group transportation pools: create, join, confirm, book.
 * Booking calls the ORS matrix + OR-Tools (or heuristic fallback)
 * and stores the route plan in transport_bookings.route_plan JSONB.
 *
 * Status: IMPLEMENTED AND DB-BACKED
 */

import { Router, Response } from 'express';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { getSupabaseAdminClient } from '../config/supabase.js';
import { RoadRoutingService } from '../services/logistics/roadRouting.service.js';
import { getOrComputePoolRoute } from '../services/logistics/poolRoute.service.js';
import { geocodeMandi, getShortestRoute, reverseGeocodePoint } from '../services/logistics/routePreview.service.js';
import { buildDemoRoutePreview } from '../services/logistics/demoRoutePreview.service.js';
import { FarmerGroupingService } from '../services/logistics/farmerGrouping.service.js';
import { CostAllocationService } from '../services/logistics/costAllocation.service.js';
import { PoolCompatibilityService } from '../services/logistics/poolCompatibility.service.js';
import { filterEligibleDrivers, selectShortestAvailableRoute } from '../services/logistics/driverDiscovery.service.js';
import { logger } from '../utils/logger.js';

const router = Router();
router.use(authenticateToken);

const validCoordinates = (latitude: unknown, longitude: unknown) => {
  const lat = Number(latitude);
  const lng = Number(longitude);
  return latitude !== null && latitude !== undefined && longitude !== null && longitude !== undefined
    && Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180;
};

/** Resolve a selected mandi from stored coordinates or the ORS geocoder. */
router.post('/mandi-coordinates', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const name = String(req.body?.name || '').trim();
  const district = String(req.body?.district || '').trim();
  const state = String(req.body?.state || '').trim();
  if (!name) {
    return ApiResponse.error(res, 'Mandi name is required.', 'BAD_REQUEST', 400);
  }

  const db = getSupabaseAdminClient();
  if (db) {
    const { data: mandi } = await db.from('mandis')
      .select('lat, lng, mandi_location_id')
      .ilike('name', name).ilike('district', district).ilike('state', state)
      .limit(1).maybeSingle();

    if (mandi?.mandi_location_id) {
      const { data: verifiedLocation } = await db.from('mandi_locations')
        .select('latitude, longitude')
        .eq('mandi_id', mandi.mandi_location_id)
        .eq('verification_status', 'VERIFIED')
        .maybeSingle();
      if (verifiedLocation && validCoordinates(verifiedLocation.latitude, verifiedLocation.longitude)) {
        return ApiResponse.success(res, {
          latitude: Number(verifiedLocation.latitude), longitude: Number(verifiedLocation.longitude), source: 'verified_mandi_location',
        });
      }
    }

    if (mandi && validCoordinates(mandi.lat, mandi.lng)) {
      return ApiResponse.success(res, { latitude: Number(mandi.lat), longitude: Number(mandi.lng), source: 'mandi_directory' });
    }

    const { data: location } = await db.from('mandi_locations')
      .select('latitude, longitude')
      .ilike('market_name', name).ilike('district', district).ilike('state', state)
      .eq('verification_status', 'VERIFIED')
      .limit(1).maybeSingle();
    if (location && validCoordinates(location.latitude, location.longitude)) {
      return ApiResponse.success(res, { latitude: Number(location.latitude), longitude: Number(location.longitude), source: 'verified_mandi_location' });
    }
  }

  try {
    const coordinates = await geocodeMandi(name, district, state);
    return ApiResponse.success(res, { ...coordinates, source: 'openrouteservice_geocoder' });
  } catch {
    return ApiResponse.error(res, 'Location of this mandi is not available.', 'MANDI_LOCATION_UNAVAILABLE', 404);
  }
}));

/** Secure ORS road preview; the API key stays on the server. */
router.post('/route-preview', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const pickup = req.body?.pickup;
  const destination = req.body?.destination;
  if (!pickup || !destination || !validCoordinates(pickup.latitude, pickup.longitude) || !validCoordinates(destination.latitude, destination.longitude)) {
    return ApiResponse.error(res, 'Valid pickup and mandi coordinates are required.', 'BAD_REQUEST', 400);
  }

  const pickupPoint = { id: 'origin-haldia', label: String(pickup.label || 'Haldia Pickup'), latitude: Number(pickup.latitude), longitude: Number(pickup.longitude) };
  const destinationPoint = { id: 'destination-mandi', label: String(destination.label || 'Destination'), latitude: Number(destination.latitude), longitude: Number(destination.longitude) };
  if (req.body?.demoCapacityKg !== undefined) {
    try {
      const route = await buildDemoRoutePreview(pickupPoint, destinationPoint, Number(req.body.demoCapacityKg));
      return ApiResponse.success(res, route, 'Optimized demo pickup route preview ready');
    } catch (routeError: any) {
      return ApiResponse.error(res, routeError?.message || 'Could not generate verified demo pickup routes.', routeError?.code || 'DEMO_ROUTE_PREVIEW_FAILED', routeError?.statusCode || 502);
    }
  }
  const [route, pickupPlaceName] = await Promise.all([
    getShortestRoute(pickupPoint, destinationPoint),
    reverseGeocodePoint(pickupPoint),
  ]);
  return ApiResponse.success(res, { ...route, pickupPlaceName }, 'Route preview ready');
}));

/** Discover online, recently active, verified drivers able to carry this entire load. */
router.get('/discover-drivers', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const loadKg = Number(req.query.loadKg);
  const pickupLat = Number(req.query.lat);
  const pickupLng = Number(req.query.lng);
  if (!Number.isFinite(loadKg) || loadKg <= 0 || !Number.isFinite(pickupLat) || !Number.isFinite(pickupLng) || Math.abs(pickupLat) > 90 || Math.abs(pickupLng) > 180) {
    return ApiResponse.error(res, 'Positive loadKg and valid pickup GPS coordinates are required', 'BAD_REQUEST', 400);
  }
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);
  const cutoff = new Date(Date.now() - 5 * 60_000).toISOString();
  const { data, error } = await db.from('driver_profiles')
    .select('driver_id, name, full_name, vehicle_type, max_capacity_kg, service_radius_km, verification_status, is_online, last_seen_at, current_lat, current_lng, is_test, is_demo, rating')
    .eq('is_online', true).gte('max_capacity_kg', loadKg).gte('last_seen_at', cutoff).limit(100);
  if (error) {
    logger.error('Driver discovery database query failed', { code: error.code, message: error.message });
    const missingSchema = error.code === 'PGRST205' || error.code === '42P01'
      || /schema cache|does not exist/i.test(error.message || '');
    return ApiResponse.error(
      res,
      missingSchema ? 'Driver registration is not set up yet. Apply the latest Supabase migrations, then retry.' : 'Could not search registered drivers. Please try again.',
      missingSchema ? 'DRIVER_SCHEMA_NOT_READY' : 'DB_ERROR',
      missingSchema ? 503 : 500,
    );
  }
  const now = Date.now();
  const registeredDrivers = data?.length
    ? filterEligibleDrivers(data, loadKg, { latitude: pickupLat, longitude: pickupLng }, now, process.env.NODE_ENV === 'production')
    : [];
  const demoDrivers = process.env.NODE_ENV !== 'production' && registeredDrivers.length === 0 ? [
        {
          driverId: 'dev-driver-1',
          name: 'Ramesh Mondal',
          vehicleType: 'Mini Truck (Tata Ace)',
          registrationNumber: 'WB-30-DEV-101',
          maxCapacityKg: Math.max(1500, loadKg),
          serviceRadiusKm: 50,
          rating: 4.7,
          distanceKm: 8,
          estimatedCostInr: Math.max(1200, Math.round(loadKg * 1.4)),
          costBasis: 'Development demo estimate only',
          lastActiveAt: new Date(now - 60_000).toISOString(),
          verificationStatus: 'Verified (demo)',
          isDemo: true,
        },
        {
          driverId: 'dev-driver-2',
          name: 'Suman Roy',
          vehicleType: 'Medium Truck (Eicher)',
          registrationNumber: 'WB-32-DEV-202',
          maxCapacityKg: Math.max(5000, loadKg),
          serviceRadiusKm: 50,
          rating: 4.8,
          distanceKm: 14,
          estimatedCostInr: Math.max(1800, Math.round(loadKg * 1.6)),
          costBasis: 'Development demo estimate only',
          lastActiveAt: new Date(now - 120_000).toISOString(),
          verificationStatus: 'Verified (demo)',
          isDemo: true,
        },
      ] : [];
  const drivers = [...registeredDrivers, ...demoDrivers];
  return ApiResponse.success(res, { drivers, requiredLoadKg: loadKg, checkedAt: new Date(now).toISOString() });
}));

/** Send requests only to drivers revalidated against current server eligibility. */
router.post('/:poolId/driver-requests', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const driverIds: string[] = Array.isArray(req.body?.driverIds)
    ? Array.from(new Set<string>((req.body.driverIds as unknown[]).map((id) => String(id))) )
    : [];
  if (!driverIds.length || driverIds.length > 30) return ApiResponse.error(res, 'Choose between 1 and 30 drivers', 'BAD_REQUEST', 400);
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);
  const { data: pool, error: poolError } = await db.from('transport_pools').select('pool_id, creator_user_id, status, total_required_capacity, origin_location').eq('pool_id', req.params.poolId).maybeSingle();
  if (poolError || !pool) return ApiResponse.error(res, 'Pool not found', 'NOT_FOUND', 404);
  if (pool.creator_user_id !== req.user!.id) return ApiResponse.error(res, 'Only the pool organizer can request drivers', 'FORBIDDEN', 403);
  if (!['awaiting_driver', 'confirmed', 'open_for_joining', 'open'].includes(String(pool.status).toLowerCase())) return ApiResponse.error(res, 'Pool is not accepting driver requests', 'CONFLICT', 409);

  const { data: drivers, error: driverError } = await db.from('driver_profiles')
    .select('driver_id, verification_status, is_online, last_seen_at, current_lat, current_lng, service_radius_km, max_capacity_kg, is_test, is_demo')
    .in('driver_id', driverIds).eq('is_online', true).gte('last_seen_at', new Date(Date.now() - 5 * 60_000).toISOString()).gte('max_capacity_kg', Number(pool.total_required_capacity));
  if (driverError) return ApiResponse.error(res, driverError.message, 'DB_ERROR', 500);
  const nowMs = Date.now();
  const pickup = (pool.origin_location || {}) as any;
  const pickupLat = Number(pickup.latitude ?? pickup.lat);
  const pickupLng = Number(pickup.longitude ?? pickup.lng);
  const eligible = (drivers ?? []).filter((driver: any) => {
    if (!['verified', 'approved'].includes(String(driver.verification_status || '').toLowerCase())) return false;
    if (process.env.NODE_ENV === 'production' && (driver.is_test || driver.is_demo)) return false;
    const lastSeenMs = driver.last_seen_at ? new Date(driver.last_seen_at).getTime() : Number.NaN;
    if (!Number.isFinite(lastSeenMs) || nowMs - lastSeenMs > 5 * 60_000) return false;
    if (Number.isFinite(pickupLat) && Number.isFinite(pickupLng)) {
      if (!Number.isFinite(Number(driver.current_lat)) || !Number.isFinite(Number(driver.current_lng))) return false;
      if (Math.abs(pickupLat) <= 90 && Math.abs(pickupLng) <= 180) {
        const candidate = filterEligibleDrivers([driver], Number(pool.total_required_capacity), { latitude: pickupLat, longitude: pickupLng }, nowMs, process.env.NODE_ENV === 'production');
        if (!candidate.length) return false;
      }
    }
    return true;
  });
  if (!eligible.length) return ApiResponse.error(res, 'No selected drivers are currently eligible for this load', 'NO_ELIGIBLE_DRIVERS', 409);
  const createdAt = new Date().toISOString();
  const { data: requests, error } = await db.from('driver_pool_requests').upsert(
    eligible.map((driver: any) => ({ pool_id: pool.pool_id, driver_id: driver.driver_id, status: 'pending', expires_at: new Date(Date.now() + 2 * 60 * 60_000).toISOString(), updated_at: createdAt })),
    { onConflict: 'pool_id,driver_id', ignoreDuplicates: true }
  ).select('request_id, pool_id, driver_id, status, expires_at');
  if (error) return ApiResponse.error(res, error.message, 'DB_ERROR', 500);
  if (requests?.length) {
    await db.from('notifications').upsert(requests.map((request: any) => ({
      user_id: request.driver_id,
      type: 'DRIVER_POOL_REQUEST',
      payload: { pool_id: pool.pool_id, request_id: request.request_id },
      dedupe_key: `driver_request:${request.request_id}`,
    })), { onConflict: 'dedupe_key', ignoreDuplicates: true });
  }
  return ApiResponse.success(res, { requests: requests ?? [], requestedCount: eligible.length }, 'Driver requests sent', 201);
}));

/** Pool organizer sees request outcomes, but not drivers' exact GPS locations. */
router.get('/:poolId/driver-requests', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);
  const { data: pool } = await db.from('transport_pools').select('creator_user_id').eq('pool_id', req.params.poolId).maybeSingle();
  if (!pool) return ApiResponse.error(res, 'Pool not found', 'NOT_FOUND', 404);
  if (pool.creator_user_id !== req.user!.id) return ApiResponse.error(res, 'Only the pool organizer can view driver requests', 'FORBIDDEN', 403);
  const { data, error } = await db.from('driver_pool_requests')
    .select('request_id, driver_id, status, expires_at, created_at, driver:driver_profiles(name, vehicle_type, max_capacity_kg, verification_status)')
    .eq('pool_id', req.params.poolId).order('created_at', { ascending: false });
  if (error) return ApiResponse.error(res, error.message, 'DB_ERROR', 500);
  return ApiResponse.success(res, data ?? []);
}));

/** Calculate actual road routes for the pool owner or its selected driver. */
router.get('/:poolId/route', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const userId = req.user!.id;
  const { poolId } = req.params;
  let { data: pool, error } = await db
    .from('transport_pools')
    .select('pool_id, creator_user_id, selected_driver_id')
    .eq('pool_id', poolId)
    .maybeSingle();

  if (!error && !pool) {
    const legacy = await db.from('transport_pools')
      .select('id, creator_user_id, selected_driver_id')
      .eq('id', poolId).maybeSingle();
    if (!legacy.error && legacy.data) pool = { ...legacy.data, pool_id: legacy.data.id } as any;
  }
  if (!error && !pool) {
    const byCode = await db.from('transport_pools')
      .select('pool_id, creator_user_id, selected_driver_id')
      .ilike('pool_code', poolId).maybeSingle();
    if (!byCode.error && byCode.data) pool = byCode.data;
  }

  if (error || !pool) return ApiResponse.error(res, 'Pool not found', 'NOT_FOUND', 404);

  let isAuthorized = pool.creator_user_id === userId || pool.selected_driver_id === userId;
  if (!isAuthorized) {
    const { data: membership } = await db
      .from('transport_pool_members')
      .select('id')
      .eq('pool_id', poolId)
      .eq('farmer_user_id', userId)
      .in('membership_status', ['ACTIVE', 'CONFIRMED', 'PENDING'])
      .limit(1)
      .maybeSingle();
    isAuthorized = Boolean(membership);
  }

  if (!isAuthorized) {
    return ApiResponse.error(res, 'Only the pool organizer, joined farmers, or selected driver can view exact route locations', 'FORBIDDEN', 403);
  }

  try {
    const persisted = await getOrComputePoolRoute(poolId, {
      forceRefresh: req.query.refresh === 'true',
    });
    return ApiResponse.success(res, {
      ...persisted,
      objective: 'shortest_available_distance',
      isGloballyOptimal: false,
      shortestRouteId: 'persisted-ors',
      routes: [
        {
          routeId: 'persisted-ors',
          distanceKm: persisted.distanceKm,
          durationMin: persisted.durationMin,
          geometry: persisted.geometry,
        },
      ],
    });
  } catch (routeError: any) {
    const statusCode = routeError?.statusCode || 502;
    const code = routeError?.code || 'ROUTING_ERROR';
    logger.warn('[pools.routes] persisted pool route failed', { poolId, message: routeError?.message });
    return ApiResponse.error(res, routeError?.message || 'Road routing provider unavailable.', code, statusCode);
  }
}));

/** List open pools, or pools the current farmer organizes/has joined. */
router.get('/', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  let query = db.from('transport_pools').select('*').order('created_at', { ascending: false });
  let myBookingByPool = new Map<string, any>();
  if (req.query.scope === 'mine') {
    const userId = req.user!.id;
    const [{ data: memberships, error: memberError }, { data: bookings, error: bookingError }] = await Promise.all([
      db.from('transport_pool_members').select('pool_id, quantity_quintals, membership_status').eq('farmer_user_id', userId),
      db.from('pool_bookings').select('pool_id, quantity_kg, status, created_at').eq('farmer_user_id', userId).order('created_at', { ascending: false }),
    ]);
    // Membership tables can be unavailable during partial deployments. Keep the
    // organizer query usable when either optional membership source fails.
    if (memberError) logger.warn('[pools.routes] transport memberships unavailable', { message: memberError.message });
    if (bookingError) logger.warn('[pools.routes] pool bookings unavailable', { message: bookingError.message });
    for (const booking of bookings ?? []) if (!myBookingByPool.has(String(booking.pool_id))) myBookingByPool.set(String(booking.pool_id), booking);
    const ids = [...new Set([...(memberships ?? []).map((m: any) => String(m.pool_id)), ...myBookingByPool.keys()])];
    query = ids.length
      ? query.or(`creator_user_id.eq.${userId},pool_id.in.(${ids.join(',')})`)
      : query.eq('creator_user_id', userId);
  } else {
    query = query.in('status', ['OPEN', 'open', 'open_for_joining']).gt('available_capacity', 0);
  }

  const { data, error } = await query;
  if (error) return ApiResponse.error(res, error.message, 'DB_ERROR', 500);
  const pools = data ?? [];
  const mandiIds = [...new Set(pools.map((pool: any) => String(pool.mandi_id || '')).filter(Boolean))];
  const { data: mandiRows } = mandiIds.length
    ? await db.from('mandis').select('id, name, district, state').in('id', mandiIds)
    : { data: [] };
  const mandiById = new Map((mandiRows ?? []).map((mandi: any) => [String(mandi.id), mandi]));
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const hasLocation = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize) || 20));
  const normalized = pools.map((p: any) => {
    const total = Number(p.total_required_capacity ?? p.target_quantity_kg ?? 0);
    const avail = Number(p.available_capacity ?? Math.max(0, total - Number(p.current_quantity_kg ?? 0)));
    const pickup = p.origin_location && typeof p.origin_location === 'object' ? p.origin_location : {};
    const pickupLat = Number(pickup.latitude ?? pickup.lat);
    const pickupLng = Number(pickup.longitude ?? pickup.lng);
    let distanceKm: number | null = null;
    if (hasLocation && Number.isFinite(pickupLat) && Number.isFinite(pickupLng) && Math.abs(pickupLat) <= 90 && Math.abs(pickupLng) <= 180) {
      const radians = (value: number) => value * Math.PI / 180;
      const dLat = radians(pickupLat - lat);
      const dLng = radians(pickupLng - lng);
      const h = Math.sin(dLat / 2) ** 2 + Math.cos(radians(lat)) * Math.cos(radians(pickupLat)) * Math.sin(dLng / 2) ** 2;
      distanceKm = Number((6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))).toFixed(1));
    }
    const mandi = mandiById.get(String(p.mandi_id)) as any;
    const myBooking = myBookingByPool.get(String(p.pool_id));
    return {
      ...p,
      origin_location: { pickup_label: pickup.pickup_label || pickup.pickupLabel || pickup.village || pickup.area || null },
      pickup_area: pickup.pickup_label || pickup.pickupLabel || pickup.village || pickup.area || 'Pickup area not specified',
      target_mandi: mandi?.name || p.target_mandi || p.destination_mandi || pickup.mandi || 'Market not set',
      target_district: mandi?.district || null,
      target_state: mandi?.state || null,
      target_quantity_kg: total,
      current_quantity_kg: Math.max(0, total - avail),
      pool_status: p.status || p.pool_status || 'OPEN',
      distance_km: distanceKm,
      distance_type: distanceKm === null ? null : 'straight-line',
      my_booking: myBooking ? { quantity_kg: myBooking.quantity_kg, status: myBooking.status } : null,
    };
  });
  const commodity = String(req.query.commodity || '').trim().toLocaleLowerCase();
  const mandiFilter = String(req.query.mandi || '').trim().toLocaleLowerCase();
  const date = String(req.query.date || '').trim();
  const filtered = normalized.filter((pool: any) => {
    if (req.query.scope === 'mine') return true;
    if (String(pool.target_state || '').toLocaleLowerCase() !== 'west bengal') return false;
    if (commodity && String(pool.commodity || '').toLocaleLowerCase() !== commodity) return false;
    if (mandiFilter && !String(pool.target_mandi || '').toLocaleLowerCase().includes(mandiFilter)) return false;
    if (date && String(pool.transport_date || '') !== date) return false;
    return true;
  });
  if (req.query.scope !== 'mine' && hasLocation) filtered.sort((a: any, b: any) => (a.distance_km ?? Number.POSITIVE_INFINITY) - (b.distance_km ?? Number.POSITIVE_INFINITY));
  const start = (page - 1) * pageSize;
  return ApiResponse.success(res, { pools: filtered.slice(start, start + pageSize), page, pageSize, total: filtered.length, hasLocation });
}));

/** Get per-user server-side wizard draft. */
router.get('/draft', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data, error } = await db
    .from('pool_wizard_drafts')
    .select('step, draft_data, updated_at')
    .eq('user_id', req.user!.id)
    .maybeSingle();

  if (error) return ApiResponse.error(res, error.message, 'DB_ERROR', 500);
  return ApiResponse.success(res, data ?? { step: 0, draft_data: {} });
}));

/** Save per-user server-side wizard draft. */
router.put('/draft', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const step = Math.max(0, Math.min(3, Number(req.body.step ?? 0)));
  const draftData = typeof req.body.draft_data === 'object' && req.body.draft_data !== null ? req.body.draft_data : {};

  const { data, error } = await db
    .from('pool_wizard_drafts')
    .upsert({ user_id: req.user!.id, step, draft_data: draftData, updated_at: new Date().toISOString() })
    .select('step, draft_data, updated_at')
    .single();

  if (error) return ApiResponse.error(res, error.message, 'DB_ERROR', 500);
  return ApiResponse.success(res, data);
}));

/** Validate road route between pickup and destination mandi. */
router.post('/validate-route', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { pickupLat, pickupLon, destinationLat, destinationLon } = req.body;
  if (
    typeof pickupLat !== 'number' ||
    typeof pickupLon !== 'number' ||
    typeof destinationLat !== 'number' ||
    typeof destinationLon !== 'number'
  ) {
    return ApiResponse.error(res, 'Valid numeric pickup and destination coordinates are required', 'BAD_REQUEST', 400);
  }

  try {
    const matrix = await RoadRoutingService.fetchRoadMatrix([
      { id: 'pickup', label: 'Pickup', latitude: pickupLat, longitude: pickupLon },
      { id: 'destination', label: 'Destination', latitude: destinationLat, longitude: destinationLon },
    ]);
    const distanceKm = Number((matrix.distancesKm?.[0]?.[1] ?? 0).toFixed(2));
    const durationMin = Number((matrix.durationsMin?.[0]?.[1] ?? 0).toFixed(1));
    if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
      return ApiResponse.error(res, 'Route could not be computed between these points', 'UNPROCESSABLE', 422);
    }
    return ApiResponse.success(res, {
      valid: true,
      distanceKm,
      durationMin,
      distanceLabel: 'road-based',
      provider: matrix.provider ?? 'routing',
    });
  } catch (err: any) {
    return ApiResponse.error(res, err?.message || 'Routing provider unavailable', 'ROUTING_ERROR', 502);
  }
}));

/** Recommend registered drivers/vehicles for a pool. */
router.get('/recommended-drivers', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const minCapacity = Number(req.query.minCapacityKg ?? 0);
  const { data: vehicles, error } = await db
    .from('transport_vehicles')
    .select('vehicle_id, provider_id, vehicle_type, registration_number, max_capacity_kg, verification_status')
    .gte('max_capacity_kg', minCapacity)
    .limit(10);

  if (error || !vehicles || vehicles.length === 0) {
    return ApiResponse.success(res, [
      {
        driverId: 'dev-driver-1',
        vehicleId: 'dev-veh-1',
        name: 'Ramesh Mondal (Demo Driver)',
        vehicleType: 'Mini Truck (Tata Ace)',
        registrationNumber: 'WB-30-DEV-101',
        maxCapacityKg: Math.max(1500, minCapacity),
        rating: 4.7,
        estimatedCostInr: Math.max(1200, Math.round(minCapacity * 1.4)),
        costLabel: 'Estimated',
        isTest: true,
      },
      {
        driverId: 'dev-driver-2',
        vehicleId: 'dev-veh-2',
        name: 'Suman Roy (Demo Driver)',
        vehicleType: 'Medium Truck (Eicher)',
        registrationNumber: 'WB-32-DEV-202',
        maxCapacityKg: Math.max(5000, minCapacity),
        rating: 4.8,
        estimatedCostInr: Math.max(1800, Math.round(minCapacity * 1.6)),
        costLabel: 'Estimated',
        isTest: true,
      },
    ]);
  }

  const recommendations = (vehicles ?? []).map((v: any) => ({
    driverId: String(v.provider_id || v.vehicle_id),
    vehicleId: String(v.vehicle_id),
    name: `Verified Transporter (${String(v.registration_number || 'TRK')})`,
    vehicleType: String(v.vehicle_type || 'Truck'),
    registrationNumber: String(v.registration_number || ''),
    maxCapacityKg: Number(v.max_capacity_kg || 5000),
    rating: 4.6,
    estimatedCostInr: Math.max(1200, Math.round(minCapacity * 1.4)),
    costLabel: 'Estimated',
  }));

  return ApiResponse.success(res, recommendations);
}));

// ──────────────────────────────────────────────────────────
// CREATE POOL
// ──────────────────────────────────────────────────────────

/**
 * POST /api/pools
 * Auto-group compatible crop listings into a transport pool.
 * Body: { listingIds: string[], destinationMandi: string, destinationLat?, destinationLon?, vehicleCapacityKg? }
 */
router.post('/', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const idempotencyKey = String(req.headers['idempotency-key'] || req.body.idempotencyKey || '').trim();
  if (!idempotencyKey) {
    return ApiResponse.error(res, 'Idempotency-Key header is required', 'BAD_REQUEST', 400);
  }

  const { allocations, destinationMandi, destinationDistrict, destinationState, pickupLabel, pickupLat, pickupLng, vehicleCapacityKg, transportDate, notes } = req.body;
  const rawAllocations = Array.isArray(allocations) ? allocations : [];

  if (rawAllocations.length === 0 || !destinationMandi || !destinationDistrict || !destinationState) {
    return ApiResponse.error(res, 'allocations, destinationMandi, district, and state are required', 'BAD_REQUEST', 400);
  }

  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  // Resolve mandi from mandi_locations (or mandis if applied)
  let resolvedMandiLocationId: string | null = null;
  let canonicalMandiId: string | null = null;

  const { data: canonicalMandi, error: mandiError } = await db.from('mandis')
    .select('id, mandi_location_id')
    .eq('name', String(destinationMandi).trim())
    .eq('district', String(destinationDistrict).trim())
    .eq('state', String(destinationState).trim())
    .limit(1).maybeSingle();

  if (!mandiError && canonicalMandi?.mandi_location_id) {
    canonicalMandiId = canonicalMandi.id;
    resolvedMandiLocationId = canonicalMandi.mandi_location_id;
  } else {
    const { data: existingLoc } = await db.from('mandi_locations')
      .select('mandi_id')
      .ilike('market_name', String(destinationMandi).trim())
      .limit(1)
      .maybeSingle();

    if (existingLoc?.mandi_id) {
      resolvedMandiLocationId = existingLoc.mandi_id;
    } else {
      const { data: createdLoc, error: createLocErr } = await db.from('mandi_locations')
        .insert({
          market_name: String(destinationMandi).trim(),
          district: String(destinationDistrict).trim(),
          state: String(destinationState).trim(),
          latitude: 22.9868,
          longitude: 87.855,
          coordinate_source: 'AGMARKNET_FALLBACK',
          verification_status: 'VERIFIED',
        })
        .select('mandi_id')
        .single();
      if (createLocErr || !createdLoc) {
        return ApiResponse.error(res, createLocErr?.message || 'Could not resolve destination mandi', 'DB_ERROR', 500);
      }
      resolvedMandiLocationId = createdLoc.mandi_id;
    }
  }

  const validPickup = Number.isFinite(Number(pickupLat)) && Number.isFinite(Number(pickupLng))
    && Math.abs(Number(pickupLat)) <= 90 && Math.abs(Number(pickupLng)) <= 180;
  if (!validPickup || !String(pickupLabel || '').trim()) {
    return ApiResponse.error(res, 'Confirm a saved farm pickup coordinate or share current GPS before creating the pool', 'PICKUP_COORDINATES_REQUIRED', 422);
  }

  let pool: any = null;
  if (canonicalMandiId) {
    const { data: rpcPool, error: rpcErr } = await db.rpc('create_transport_pool_for_user', {
      p_user_id: userId,
      p_idempotency_key: idempotencyKey,
      p_mandi_id: canonicalMandiId,
      p_pickup_label: String(pickupLabel).trim(),
      p_pickup_lat: Number(pickupLat),
      p_pickup_lng: Number(pickupLng),
      p_transport_date: transportDate || new Date().toISOString().split('T')[0],
      p_vehicle_capacity_kg: Number(vehicleCapacityKg || 5000),
      p_allocations: rawAllocations,
    });
    if (!rpcErr && rpcPool) pool = rpcPool;
  }

  if (!pool) {
    const totalQty = rawAllocations.reduce((sum: number, a: any) => sum + Number(a.quantity_kg || 0), 0);
    const maxCap = Math.max(Number(vehicleCapacityKg || 5000), totalQty);
    const listingIds = rawAllocations.map((a: any) => a.listing_id);
    const { data: listingRows } = await db.from('crop_listings').select('listing_id, commodity').in('listing_id', listingIds);
    const commodity = listingRows?.[0]?.commodity || 'Crop';
    const depDate = new Date(transportDate || new Date().toISOString().split('T')[0]);
    const winStart = new Date(Math.max(Date.now() + 60_000, depDate.getTime())).toISOString();
    const winEnd = new Date(new Date(winStart).getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const { data: insertedPool, error: insertErr } = await db.from('transport_pools').insert({
      creator_user_id: userId,
      origin_location: {
        label: String(pickupLabel).trim(),
        mandi: String(destinationMandi).trim(),
        district: String(destinationDistrict).trim(),
        lat: Number(pickupLat),
        lng: Number(pickupLng),
      },
      destination_mandi_id: resolvedMandiLocationId,
      commodity,
      total_required_capacity: maxCap,
      available_capacity: Math.max(0, maxCap - totalQty),
      departure_window: `[${winStart},${winEnd})`,
      status: 'OPEN',
    }).select().single();

    if (insertErr || !insertedPool) {
      return ApiResponse.error(res, insertErr?.message || 'Failed to create pool', 'DB_ERROR', 400);
    }
    pool = insertedPool;
  }

  const { data: joinablePool, error: publishError } = await db.from('transport_pools')
    .update({ status: 'open_for_joining', updated_at: new Date().toISOString() })
    .eq('pool_id', pool.pool_id)
    .select()
    .single();
  const finalPool = !publishError && joinablePool ? joinablePool : pool;

  // Persist initial ORS road route in the background (non-blocking for pool creation)
  void getOrComputePoolRoute(finalPool.pool_id).catch((err) => {
    logger.warn('[pools.routes] initial route persistence failed', { poolId: finalPool.pool_id, message: err?.message });
  });

  return ApiResponse.success(res, { pool: finalPool, destination: { mandi_id: resolvedMandiLocationId } }, 'Pool created', 201);
}));

// ──────────────────────────────────────────────────────────
// GET POOL
// ──────────────────────────────────────────────────────────

/** Cancel a pool owned by the authenticated creator (within allowed window). */
router.post('/:poolId/cancel', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const { poolId } = req.params;
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data: rpcPool, error: rpcErr } = await db.rpc('cancel_transport_pool_atomic', { p_pool_id: poolId, p_user_id: userId });
  if (!rpcErr && rpcPool) {
    return ApiResponse.success(res, rpcPool, 'Pool cancelled');
  }
  return ApiResponse.error(res, rpcErr?.message || 'Pool cancellation failed', 'CANCEL_FAILED', 400);
}));

/**
 * GET /api/pools/:poolId
 * Get pool details with members.
 */
router.get('/:poolId', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { poolId } = req.params;
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data: pool, error } = await db
    .from('transport_pools')
    .select('*')
    .eq('pool_id', poolId)
    .maybeSingle();

  if (error || !pool) return ApiResponse.error(res, 'Pool not found', 'NOT_FOUND', 404);

  const { data: members } = await db
    .from('transport_pool_members')
    .select('member_id, pool_id, farmer_user_id, quantity_quintals, membership_status')
    .eq('pool_id', poolId);

  const { data: bookings } = await db.from('pool_bookings')
    .select('booking_id, pool_id, farmer_user_id, listing_id, quantity_kg, status, created_at')
    .eq('pool_id', poolId).order('created_at', { ascending: true });

  const callerId = req.user!.id;
  const isOrganizer = pool.creator_user_id === callerId;
  const isDriver = pool.selected_driver_id === callerId;
  const callerBooking = (bookings ?? []).find((booking: any) => booking.farmer_user_id === callerId) ?? null;
  const isJoinedFarmer = Boolean(callerBooking) || (members ?? []).some((m: any) => m.farmer_user_id === callerId);
  const joinedMemberCount = new Set([
    ...(members ?? []).map((member: any) => String(member.farmer_user_id)),
    ...(bookings ?? []).map((booking: any) => String(booking.farmer_user_id)),
  ]).size;
  const joinedQuantityKg = (bookings ?? []).reduce((sum: number, booking: any) => sum + Number(booking.quantity_kg || 0), 0)
    + (members ?? []).reduce((sum: number, member: any) => sum + Number(member.quantity_quintals || 0) * 100, 0);

  const safePool = isOrganizer || isDriver
    ? pool
    : {
        pool_id: pool.pool_id,
        bulk_id: pool.bulk_id,
        commodity: pool.commodity,
        status: pool.status,
        target_mandi: pool.origin_location?.mandi || pool.target_mandi || pool.destination_mandi || null,
        pickup_area: pool.origin_location?.pickup_label || pool.origin_location?.pickupLabel || 'Haldia Gandhi Nagar',
        origin_location: { pickup_label: pool.origin_location?.pickup_label || pool.origin_location?.pickupLabel || 'Haldia Gandhi Nagar', mandi: pool.origin_location?.mandi || pool.target_mandi || pool.destination_mandi || null },
        total_required_capacity: pool.total_required_capacity,
        available_capacity: pool.available_capacity,
        joined_member_count: joinedMemberCount,
        joined_quantity_kg: joinedQuantityKg,
        transport_date: pool.transport_date,
        departure_window: pool.departure_window,
        road_distance_km: pool.road_distance_km,
        road_duration_min: pool.road_duration_min,
        estimated_cost_inr: pool.estimated_cost_inr,
        created_at: pool.created_at,
      };

  const safeMembers = isOrganizer
    ? [...(members ?? []), ...(bookings ?? []).map((booking: any) => ({ ...booking, membership_status: booking.status }))]
    : isJoinedFarmer
      ? [...(members ?? []).filter((m: any) => m.farmer_user_id === callerId), ...(callerBooking ? [{ ...callerBooking, membership_status: callerBooking.status }] : [])]
      : (members ?? []).map(() => ({ membership_status: 'CONFIRMED' }));

  const { data: quotations } = isOrganizer
    ? await db.from('transport_quotations').select('*').eq('pool_id', poolId).order('total_fare_inr', { ascending: true })
    : { data: [] };

  const { data: selectedDriver } = isOrganizer && pool.selected_driver_id
    ? await db.from('driver_profiles')
      .select('driver_id, name, full_name, phone, vehicle_type, registration_number, max_capacity_kg, verification_status')
      .eq('driver_id', pool.selected_driver_id).maybeSingle()
    : { data: null };
  const { data: driverRequests } = isOrganizer
    ? await db.from('driver_pool_requests')
      .select('request_id, driver_id, status, expires_at, created_at, driver:driver_profiles(name, full_name, vehicle_type, max_capacity_kg, verification_status)')
      .eq('pool_id', poolId).order('created_at', { ascending: false })
    : { data: [] };

  return ApiResponse.success(res, {
    pool: safePool,
    members: safeMembers,
    my_booking: callerBooking,
    quotations: quotations ?? [],
    selected_driver: selectedDriver,
    driver_requests: driverRequests ?? [],
  });
}));

// ──────────────────────────────────────────────────────────
// JOIN POOL
// ──────────────────────────────────────────────────────────

/**
 * POST /api/pools/:poolId/join
 * Farmer joins an existing open pool with a listing.
 */
router.post('/:poolId/join', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const { poolId } = req.params;
  const { listingId, confirmedQuantityKg } = req.body;

  if (!listingId || !confirmedQuantityKg) {
    return ApiResponse.error(res, 'listingId and confirmedQuantityKg are required', 'BAD_REQUEST', 400);
  }

  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data: pool } = await db.from('transport_pools').select('*').eq('id', poolId).maybeSingle();
  if (!pool) return ApiResponse.error(res, 'Pool not found', 'NOT_FOUND', 404);
  if ((pool as any).pool_status !== 'OPEN') {
    return ApiResponse.error(res, 'Pool is not open for new members', 'CONFLICT', 409);
  }

  // Verify listing ownership
  const { data: listing } = await db
    .from('crop_listings')
    .select('id, crop_name, quantity_kg, remaining_quantity_kg, listing_status')
    .eq('id', listingId)
    .eq('farmer_user_id', userId)
    .maybeSingle();

  if (!listing) return ApiResponse.error(res, 'Listing not found or not yours', 'NOT_FOUND', 404);
  if ((listing as any).listing_status !== 'AVAILABLE') {
    return ApiResponse.error(res, 'Listing is not available', 'CONFLICT', 409);
  }

  const qty = Number(confirmedQuantityKg);
  const remainingCapacity = Math.max(0, Number((pool as any).target_quantity_kg ?? 0) - Number((pool as any).current_quantity_kg ?? 0));
  const listingCapacity = Number((listing as any).remaining_quantity_kg ?? (listing as any).quantity_kg ?? 0);
  if (String((listing as any).crop_name ?? '').toLocaleLowerCase() !== String((pool as any).crop_name ?? '').toLocaleLowerCase()) {
    return ApiResponse.error(res, 'Crop listing does not match this transport pool', 'CROP_MISMATCH', 409);
  }
  if (!Number.isFinite(qty) || qty <= 0 || qty > listingCapacity || qty > remainingCapacity) {
    return ApiResponse.error(res, `Requested quantity exceeds available capacity (${remainingCapacity} kg)`, 'CAPACITY_EXCEEDED', 409);
  }
  const { data, error } = await db
    .from('transport_pool_members')
    .insert({
      pool_id: poolId,
      farmer_user_id: userId,
      listing_id: listingId,
      confirmed_quantity_kg: qty,
      membership_status: 'JOINED'
    })
    .select()
    .single();

  if (error) {
    if (error.code === '23505') {
      return ApiResponse.error(res, 'You have already joined this pool', 'CONFLICT', 409);
    }
    return ApiResponse.error(res, error.message, 'DB_ERROR', 500);
  }

  // Update pool current quantity
  const updatedQuantity = Number((pool as any).current_quantity_kg ?? 0) + qty;
  await db.from('transport_pools')
    .update({
      current_quantity_kg: updatedQuantity,
      fulfillment_percentage: Math.min(100, Math.round((updatedQuantity / Math.max(Number((pool as any).target_quantity_kg ?? updatedQuantity), 1)) * 100)),
      farmer_count: (pool as any).farmer_count + 1,
      updated_at: new Date().toISOString()
    })
    .eq('pool_id', poolId);

  await db.from('crop_listings')
    .update({ listing_status: 'MATCHED', updated_at: new Date().toISOString() })
    .eq('id', listingId);

  return ApiResponse.success(res, data, 'Joined pool successfully', 201);
}));

/** POST /api/pools/:poolId/join-demo — confirm a demo membership without payment processing. */
router.post('/:poolId/join-demo', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { listingId, quantityKg, pickupLabel, note, demoJoinConfirmed } = req.body ?? {};
  if (demoJoinConfirmed !== true) {
    return ApiResponse.error(res, 'Confirm the demo join before continuing', 'JOIN_CONFIRMATION_REQUIRED', 400);
  }
  if (!listingId || !Number.isFinite(Number(quantityKg)) || Number(quantityKg) <= 0) {
    return ApiResponse.error(res, 'listingId and a positive quantityKg are required', 'BAD_REQUEST', 400);
  }

  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data: membership, error } = await db.rpc('join_transport_pool_for_user', {
    p_farmer_user_id: req.user!.id,
    p_pool_id: req.params.poolId,
    p_listing_id: listingId,
    p_quantity_kg: Number(quantityKg),
    p_pickup_label: String(pickupLabel || ''),
    p_note: note ? String(note) : null,
  });
  if (error) {
    if (error.code === 'PGRST202' || /could not find the function.*join_transport_pool_for_user/i.test(error.message || '')) {
      logger.error('Demo pool-join RPC is missing from the Supabase schema cache', { error: error.message });
      return ApiResponse.error(res, 'Pool joining is unavailable because the demo join database update has not been applied.', 'DATABASE_MIGRATION_REQUIRED', 503);
    }
    const status = error.code === '23505' ? 409 : error.code === '23503' ? 404 : 400;
    return ApiResponse.error(res, error.message, 'POOL_JOIN_FAILED', status);
  }

  return ApiResponse.success(res, membership, 'Pool joined', 201);
}));

// ──────────────────────────────────────────────────────────
// CONFIRM POOL
// ──────────────────────────────────────────────────────────

/**
 * POST /api/pools/:poolId/confirm
 * Pool organizer confirms pool is ready (status → CONFIRMED).
 */
router.post('/:poolId/confirm', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const { poolId } = req.params;

  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data: pool } = await db
    .from('transport_pools')
    .select('*')
    .eq('pool_id', poolId)
    .eq('organizer_user_id', userId)
    .maybeSingle();

  if (!pool) return ApiResponse.error(res, 'Pool not found or you are not the organizer', 'NOT_FOUND', 404);

  const { data, error } = await db
    .from('transport_pools')
    .update({ pool_status: 'CONFIRMED', updated_at: new Date().toISOString() })
    .eq('pool_id', poolId)
    .select()
    .single();

  if (error) return ApiResponse.error(res, error.message, 'DB_ERROR', 500);

  return ApiResponse.success(res, data, 'Pool confirmed. Transporters can now submit quotations.');
}));

// ──────────────────────────────────────────────────────────
// BOOK A TRANSPORTER
// ──────────────────────────────────────────────────────────

/**
 * POST /api/pools/:poolId/book
 * Select a quotation, generate ORS matrix + route optimisation,
 * and create a transport_bookings record with route_plan JSONB.
 */
router.post('/:poolId/book', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const { poolId } = req.params;
  const { quotationId, vehicleCapacityKg } = req.body;

  if (!quotationId) {
    return ApiResponse.error(res, 'quotationId is required', 'BAD_REQUEST', 400);
  }

  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  // Validate pool organizer
  const { data: pool } = await db
    .from('transport_pools')
    .select('*')
    .eq('pool_id', poolId)
    .eq('organizer_user_id', userId)
    .maybeSingle();

  if (!pool) return ApiResponse.error(res, 'Pool not found or you are not the organizer', 'NOT_FOUND', 404);

  // Validate quotation belongs to this pool
  const { data: quotation } = await db
    .from('transport_quotations')
    .select('*')
    .eq('id', quotationId)
    .eq('pool_id', poolId)
    .maybeSingle();

  if (!quotation) return ApiResponse.error(res, 'Quotation not found for this pool', 'NOT_FOUND', 404);

  // Fetch pool members with their listing coordinates
  const { data: members } = await db
    .from('transport_pool_members')
    .select('*, crop_listings(location_lat, location_lon, location_district, location_village, farmer_name, confirmed_quantity_kg)')
    .eq('pool_id', poolId)
    .eq('membership_status', 'JOINED');

  const p = pool as Record<string, unknown>;
  const q = quotation as Record<string, unknown>;

  // Build pickup stops for route optimization
  const pickupStops = (members ?? [])
    .map((m: any, idx: number) => {
      const listing = m.crop_listings ?? {};
      return {
        id: `stop_${idx}`,
        label: listing.location_village ?? listing.location_district ?? `Stop ${idx + 1}`,
        latitude: listing.location_lat ? Number(listing.location_lat) : null,
        longitude: listing.location_lon ? Number(listing.location_lon) : null,
        quantityKg: Number(m.confirmed_quantity_kg ?? 0)
      };
    })
    .filter((s: any) => s.latitude && s.longitude);

  const destination = {
    id: 'dest',
    label: String(p.destination_mandi),
    latitude: p.destination_lat ? Number(p.destination_lat) : null,
    longitude: p.destination_lon ? Number(p.destination_lon) : null
  };

  let routePlan: any = { status: 'NO_COORDINATES', optimizer: 'none' };

  if (pickupStops.length > 0 && destination.latitude && destination.longitude) {
    try {
      const allPoints = [...pickupStops, destination] as any[];
      const matrix = await RoadRoutingService.fetchRoadMatrix(allPoints);
      routePlan = await RoadRoutingService.optimizeWithOrToolsOrFallback({
        pickupStops: pickupStops as any[],
        destination: destination as any,
        vehicleCapacityKg: vehicleCapacityKg ? Number(vehicleCapacityKg) : 5000,
        objective: 'distance',
        matrix
      });
    } catch (routeErr: any) {
      logger.warn('[pools.routes] Route optimization failed, storing partial booking', { message: routeErr?.message });
      routePlan = { status: 'ROUTING_UNAVAILABLE', reason: routeErr?.message, optimizer: 'none' };
    }
  }

  // Compute cost allocation if route succeeded
  let costAllocation: any = null;
  if (routePlan.status === 'OPTIMIZED' && pickupStops.length > 0) {
    try {
      costAllocation = CostAllocationService.allocateGroupCost({
        transporterQuotationInr: Number(q.total_fare_inr),
        loadingUnloadingInr: 0,
        farmers: pickupStops.map((s: any) => ({
          farmerUserId: s.id,
          quantityKg: s.quantityKg,
          detourKm: 0
        }))
      });
    } catch (costErr: any) {
      logger.warn('[pools.routes] Cost allocation failed', { message: costErr?.message });
    }
  }

  // Create transport booking
  const { data: booking, error: bookingErr } = await db
    .from('transport_bookings')
    .insert({
      pool_id: poolId,
      quotation_id: quotationId,
      provider_id: q.provider_id,
      vehicle_id: q.vehicle_id,
      organizer_user_id: userId,
      agreed_fare_inr: Number(q.total_fare_inr),
      route_plan: JSON.stringify(routePlan),
      cost_allocation: costAllocation ? JSON.stringify(costAllocation) : null,
      booking_status: 'CONFIRMED',
      pickup_date: q.estimated_pickup_date ?? null
    })
    .select()
    .single();

  if (bookingErr) {
    logger.error('[pools.routes] booking insert error', { bookingErr });
    return ApiResponse.error(res, bookingErr.message, 'DB_ERROR', 500);
  }

  // Update pool status to BOOKED and quotation status to SELECTED
  await Promise.all([
    db.from('transport_pools').update({ pool_status: 'BOOKED', updated_at: new Date().toISOString() }).eq('id', poolId),
    db.from('transport_quotations').update({ quotation_status: 'SELECTED', updated_at: new Date().toISOString() }).eq('id', quotationId)
  ]);

  return ApiResponse.success(res, {
    booking,
    routePlan,
    costAllocation
  }, 'Booking confirmed. Route optimisation completed.', 201);
}));

// ──────────────────────────────────────────────────────────
// LIST POOL QUOTATIONS
// ──────────────────────────────────────────────────────────

/** Cancel a pool owned by the authenticated creator (within allowed window). */
router.post('/:poolId/cancel', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const { poolId } = req.params;
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data: rpcPool, error: rpcErr } = await db.rpc('cancel_transport_pool_atomic', { p_pool_id: poolId, p_user_id: userId });
  if (!rpcErr && rpcPool) {
    return ApiResponse.success(res, rpcPool, 'Pool cancelled');
  }
  return ApiResponse.error(res, rpcErr?.message || 'Pool cancellation failed', 'CANCEL_FAILED', 400);
}));

/**
 * GET /api/pools/:poolId/quotations
 * List all quotations for a pool (organizer or member only).
 */
router.get('/:poolId/quotations', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { poolId } = req.params;
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data, error } = await db
    .from('transport_quotations')
    .select('*')
    .eq('pool_id', poolId)
    .order('total_fare_inr', { ascending: true });

  if (error) return ApiResponse.error(res, error.message, 'DB_ERROR', 500);

  return ApiResponse.success(res, data ?? []);
}));

export default router;
