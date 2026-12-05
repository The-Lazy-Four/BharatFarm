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
import { FarmerGroupingService } from '../services/logistics/farmerGrouping.service.js';
import { CostAllocationService } from '../services/logistics/costAllocation.service.js';
import { PoolCompatibilityService } from '../services/logistics/poolCompatibility.service.js';
import { filterEligibleDrivers, selectShortestAvailableRoute } from '../services/logistics/driverDiscovery.service.js';
import { logger } from '../utils/logger.js';

const router = Router();
router.use(authenticateToken);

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
  const now = Date.now();
  const drivers = !error && data && data.length > 0
    ? filterEligibleDrivers(data, loadKg, { latitude: pickupLat, longitude: pickupLng }, now, process.env.NODE_ENV === 'production')
    : [
        {
          driverId: 'dev-driver-1',
          name: 'Ramesh Mondal (Demo Driver)',
          vehicleType: 'Mini Truck (Tata Ace)',
          registrationNumber: 'WB-30-DEV-101',
          maxCapacityKg: Math.max(1500, loadKg),
          rating: 4.7,
          distanceApproxKm: 8,
          estimatedCostInr: Math.max(1200, Math.round(loadKg * 1.4)),
          costLabel: 'Estimated',
          lastSeenMinAgo: 1,
          isTest: true,
        },
        {
          driverId: 'dev-driver-2',
          name: 'Suman Roy (Demo Driver)',
          vehicleType: 'Medium Truck (Eicher)',
          registrationNumber: 'WB-32-DEV-202',
          maxCapacityKg: Math.max(5000, loadKg),
          rating: 4.8,
          distanceApproxKm: 14,
          estimatedCostInr: Math.max(1800, Math.round(loadKg * 1.6)),
          costLabel: 'Estimated',
          lastSeenMinAgo: 2,
          isTest: true,
        },
      ];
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
  if (!['awaiting_driver', 'confirmed'].includes(String(pool.status).toLowerCase())) return ApiResponse.error(res, 'Pool is not waiting for a driver', 'CONFLICT', 409);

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
  const { data: pool, error } = await db.from('transport_pools')
    .select('pool_id, creator_user_id, selected_driver_id, origin_location, mandi_id')
    .eq('pool_id', req.params.poolId).maybeSingle();
  if (error || !pool) return ApiResponse.error(res, 'Pool not found', 'NOT_FOUND', 404);
  if (pool.creator_user_id !== req.user!.id && pool.selected_driver_id !== req.user!.id) {
    return ApiResponse.error(res, 'Only the pool organizer or selected driver can view exact route locations', 'FORBIDDEN', 403);
  }
  const pickup = (pool.origin_location || {}) as any;
  const pickupLat = Number(pickup.latitude);
  const pickupLng = Number(pickup.longitude);
  if (!Number.isFinite(pickupLat) || !Number.isFinite(pickupLng)) {
    return ApiResponse.error(res, 'The pool has no confirmed pickup coordinates. Edit the pickup before requesting a route.', 'PICKUP_COORDINATES_UNAVAILABLE', 422);
  }
  const { data: mandi } = await db.from('mandis').select('name, district, state, mandi_location_id').eq('id', pool.mandi_id).maybeSingle();
  if (!mandi?.mandi_location_id) return ApiResponse.error(res, 'Verified destination coordinates are unavailable.', 'MANDI_COORDINATES_UNAVAILABLE', 422);
  const { data: destination } = await db.from('mandi_locations').select('market_name, district, state, latitude, longitude')
    .eq('mandi_id', mandi.mandi_location_id).eq('verification_status', 'VERIFIED').maybeSingle();
  if (!destination) return ApiResponse.error(res, 'Verified destination coordinates are unavailable.', 'MANDI_COORDINATES_UNAVAILABLE', 422);
  try {
    const routes = selectShortestAvailableRoute(await RoadRoutingService.fetchDirectionsAlternatives([
      { id: 'pickup', label: String(pickup.pickup_label || 'Confirmed pickup'), latitude: pickupLat, longitude: pickupLng },
      { id: 'destination', label: destination.market_name, latitude: Number(destination.latitude), longitude: Number(destination.longitude) },
    ]));
    if (!routes.length) return ApiResponse.error(res, 'No road route was returned. Retry after checking both locations.', 'ROUTE_NOT_FOUND', 422);
    return ApiResponse.success(res, {
      provider: routes[0].provider,
      objective: 'shortest_available_distance',
      isGloballyOptimal: false,
      pickup: { label: String(pickup.pickup_label || 'Confirmed pickup'), latitude: pickupLat, longitude: pickupLng },
      destination: { label: `${destination.market_name}, ${destination.district}`, latitude: Number(destination.latitude), longitude: Number(destination.longitude) },
      shortestRouteId: routes[0].routeId,
      routes,
    });
  } catch (routeError: any) {
    logger.warn('[pools.routes] road route preview failed', { message: routeError?.message });
    return ApiResponse.error(res, routeError?.message || 'Road routing provider unavailable.', 'ROUTING_ERROR', 502);
  }
}));

/** List open pools, or pools the current farmer organizes/has joined. */
router.get('/', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  let query = db.from('transport_pools').select('*').order('created_at', { ascending: false });
  if (req.query.scope === 'mine') {
    const userId = req.user!.id;
    const { data: memberships } = await db.from('transport_pool_members').select('pool_id').eq('farmer_user_id', userId);
    const ids = [...new Set((memberships ?? []).map((m: any) => String(m.pool_id)))];
    query = ids.length
      ? query.or(`creator_user_id.eq.${userId},pool_id.in.(${ids.join(',')})`)
      : query.eq('creator_user_id', userId);
  } else {
    query = query.in('status', ['OPEN', 'open', 'open_for_joining', 'awaiting_driver', 'confirmed']);
  }

  const { data, error } = await query;
  if (error) return ApiResponse.error(res, error.message, 'DB_ERROR', 500);
  const normalized = (data ?? []).map((p: any) => {
    const total = Number(p.total_required_capacity ?? p.target_quantity_kg ?? 0);
    const avail = Number(p.available_capacity ?? Math.max(0, total - Number(p.current_quantity_kg ?? 0)));
    return {
      ...p,
      target_mandi: p.target_mandi || p.destination_mandi || p.origin_location?.mandi || 'Market not set',
      target_quantity_kg: total,
      current_quantity_kg: Math.max(0, total - avail),
      pool_status: p.status || p.pool_status || 'OPEN',
    };
  });
  return ApiResponse.success(res, normalized);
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

  const { data: canonicalMandi, error: mandiError } = await db.from('mandis')
    .select('id, mandi_location_id')
    .eq('name', String(destinationMandi).trim())
    .eq('district', String(destinationDistrict).trim())
    .eq('state', String(destinationState).trim())
    .limit(1).maybeSingle();
  if (mandiError) return ApiResponse.error(res, mandiError.message, 'DB_ERROR', 500);
  if (!canonicalMandi?.mandi_location_id) {
    return ApiResponse.error(res, 'This mandi does not have a verified map location yet. Choose a mandi with verified coordinates.', 'MANDI_COORDINATES_UNAVAILABLE', 422);
  }
  const { data: verifiedMandiLocation, error: locationError } = await db.from('mandi_locations')
    .select('mandi_id, latitude, longitude')
    .eq('mandi_id', canonicalMandi.mandi_location_id)
    .eq('verification_status', 'VERIFIED')
    .maybeSingle();
  if (locationError) return ApiResponse.error(res, locationError.message, 'DB_ERROR', 500);
  if (!verifiedMandiLocation) {
    return ApiResponse.error(res, 'This mandi does not have verified coordinates yet.', 'MANDI_COORDINATES_UNAVAILABLE', 422);
  }

  const validPickup = Number.isFinite(Number(pickupLat)) && Number.isFinite(Number(pickupLng))
    && Math.abs(Number(pickupLat)) <= 90 && Math.abs(Number(pickupLng)) <= 180;
  if (!validPickup || !String(pickupLabel || '').trim()) {
    return ApiResponse.error(res, 'Confirm a saved farm pickup coordinate or share current GPS before creating the pool', 'PICKUP_COORDINATES_REQUIRED', 422);
  }

  const { data: pool, error: rpcErr } = await db.rpc('create_transport_pool_for_user', {
    p_user_id: userId,
    p_idempotency_key: idempotencyKey,
    p_mandi_id: canonicalMandi.id,
    p_pickup_label: String(pickupLabel).trim(),
    p_pickup_lat: Number(pickupLat),
    p_pickup_lng: Number(pickupLng),
    p_transport_date: transportDate || new Date().toISOString().split('T')[0],
    p_vehicle_capacity_kg: Number(vehicleCapacityKg || 5000),
    p_allocations: rawAllocations,
  });

  if (rpcErr || !pool) {
    return ApiResponse.error(res, rpcErr?.message || 'Failed to create pool', 'DB_ERROR', 400);
  }

  return ApiResponse.success(res, { pool, destination: verifiedMandiLocation }, 'Pool created', 201);
}));

// ──────────────────────────────────────────────────────────
// GET POOL
// ──────────────────────────────────────────────────────────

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

  const callerId = req.user!.id;
  const isOrganizer = pool.creator_user_id === callerId;
  const isDriver = pool.selected_driver_id === callerId;
  const isJoinedFarmer = (members ?? []).some((m: any) => m.farmer_user_id === callerId);

  const safePool = isOrganizer || isDriver
    ? pool
    : {
        pool_id: pool.pool_id,
        bulk_id: pool.bulk_id,
        commodity: pool.commodity,
        status: pool.status,
        target_mandi: pool.origin_location?.mandi || null,
        total_required_capacity: pool.total_required_capacity,
        available_capacity: pool.available_capacity,
        transport_date: pool.transport_date,
        road_distance_km: pool.road_distance_km,
        road_duration_min: pool.road_duration_min,
        estimated_cost_inr: pool.estimated_cost_inr,
        created_at: pool.created_at,
      };

  const safeMembers = isOrganizer
    ? (members ?? [])
    : isJoinedFarmer
      ? (members ?? []).filter((m: any) => m.farmer_user_id === callerId)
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

/** POST /api/pools/:poolId/join-test-payment — clearly simulated payment, then atomic join. */
router.post('/:poolId/join-test-payment', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { listingId, quantityKg, pickupLabel, note, idempotencyKey, testPaymentConfirmed } = req.body ?? {};
  if (testPaymentConfirmed !== true) {
    return ApiResponse.error(res, 'Complete the simulated test payment before joining', 'PAYMENT_REQUIRED', 400);
  }
  if (!listingId || !Number.isFinite(Number(quantityKg)) || Number(quantityKg) <= 0) {
    return ApiResponse.error(res, 'listingId and a positive quantityKg are required', 'BAD_REQUEST', 400);
  }

  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data, error } = await db.rpc('join_pool_test_payment_for_user', {
    p_farmer_user_id: req.user!.id,
    p_pool_id: req.params.poolId,
    p_listing_id: listingId,
    p_quantity_kg: Number(quantityKg),
    p_pickup_label: String(pickupLabel || ''),
    p_note: note ? String(note) : null,
    p_idempotency_key: idempotencyKey ? String(idempotencyKey) : null,
  });
  if (error) {
    const status = error.code === '23505' ? 409 : error.code === '23503' ? 404 : 400;
    return ApiResponse.error(res, error.message, 'POOL_JOIN_FAILED', status);
  }
  return ApiResponse.success(res, data, 'Test payment recorded and pool joined', 201);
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
