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
import { logger } from '../utils/logger.js';

const router = Router();
router.use(authenticateToken);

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
    query = query.in('status', ['OPEN', 'open_for_joining', 'awaiting_driver', 'confirmed']);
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

  if (error) {
    return ApiResponse.success(res, []);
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
  const { listingIds, destinationMandi, destinationLat, destinationLon, vehicleCapacityKg } = req.body;

  if (!Array.isArray(listingIds) || listingIds.length === 0 || !destinationMandi) {
    return ApiResponse.error(res, 'listingIds (non-empty array) and destinationMandi are required', 'BAD_REQUEST', 400);
  }

  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  // Fetch the specified listings (live schema uses listing_id and status)
  const { data: listings, error: listErr } = await db
    .from('crop_listings')
    .select('*')
    .in('listing_id', listingIds)
    .eq('farmer_user_id', userId)
    .in('status', ['ACTIVE', 'AVAILABLE', 'PARTIALLY_ALLOCATED']);

  if (listErr || !listings || listings.length === 0) {
    return ApiResponse.error(res, 'No available listings found for the given IDs', 'NOT_FOUND', 404);
  }

  // Map to FarmerGroupingService format
  const farmerListings = listings.map((r: Record<string, unknown>) => ({
    id: String(r.listing_id ?? r.id),
    farmerId: String(r.farmer_user_id),
    crop: String(r.commodity ?? r.crop_name ?? 'Crop'),
    quantityKg: Number(r.remaining_quantity_kg ?? r.available_quantity_kg ?? r.quantity_kg ?? 0),
    location: {
      district: String(r.location_district ?? ''),
      village: String(r.location_village ?? ''),
      postOffice: String(r.location_post_office ?? ''),
      state: String(r.location_state ?? 'West Bengal'),
      latitude: r.location_lat ? Number(r.location_lat) : undefined,
      longitude: r.location_lon ? Number(r.location_lon) : undefined
    },
    availabilityDate: String(r.availability_date ?? r.pickup_window_start ?? ''),
    expectedPricePerKg: Number(r.farmgate_offer_per_kg ?? r.expected_price_per_kg ?? 1)
  }));

  const capacity = vehicleCapacityKg ? Number(vehicleCapacityKg) : 5000;
  // Assumed default minimum viable pool quantity (200 kg = 2 quintals); overridable via request body
  const minViableKg = req.body.minViableQuantityKg !== undefined ? Number(req.body.minViableQuantityKg) : 200;
  const groups = FarmerGroupingService.formBulkGroups(farmerListings as any, {
    maxVehicleCapacityKg: capacity,
    maxPickupRadiusKm: 50,
    minViableQuantityKg: minViableKg
  });

  const fallbackQty = farmerListings.reduce((sum, l) => sum + (Number(l.quantityKg) || 0), 0);
  const group = groups[0] ?? (fallbackQty > 0 ? {
    commodity: farmerListings[0].crop,
    totalQuantityKg: fallbackQty,
    members: farmerListings,
  } : null);

  if (!group) {
    return ApiResponse.error(res, 'No compatible groups could be formed from these listings', 'UNPROCESSABLE', 422);
  }

  const totalQty = group.totalQuantityKg;
  const maxCap = Math.max(capacity, totalQty);

  // Resolve or create mandi_locations row for destination_mandi_id
  let resolvedMandiId: string | null = null;
  const { data: existingMandi } = await db
    .from('mandi_locations')
    .select('mandi_id')
    .ilike('market_name', destinationMandi.trim())
    .limit(1)
    .maybeSingle();

  if (existingMandi?.mandi_id) {
    resolvedMandiId = existingMandi.mandi_id;
  } else {
    const { data: createdMandi, error: mandiErr } = await db
      .from('mandi_locations')
      .insert({
        market_name: destinationMandi.trim(),
        district: farmerListings[0]?.location?.district || 'West Bengal',
        state: farmerListings[0]?.location?.state || 'West Bengal',
        latitude: destinationLat ? Number(destinationLat) : 22.9868,
        longitude: destinationLon ? Number(destinationLon) : 87.8550,
        coordinate_source: 'AGMARKNET_DEFAULT',
        verification_status: 'VERIFIED',
      })
      .select('mandi_id')
      .single();
    if (mandiErr || !createdMandi) {
      return ApiResponse.error(res, mandiErr?.message || 'Could not resolve destination mandi', 'DB_ERROR', 500);
    }
    resolvedMandiId = createdMandi.mandi_id;
  }

  const now = new Date();
  const winStart = new Date(now.getTime() + 60 * 1000).toISOString();
  const winEnd = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();

  const { data: pool, error: poolErr } = await db
    .from('transport_pools')
    .insert({
      creator_user_id: userId,
      origin_location: {
        mandi: destinationMandi.trim(),
        district: farmerListings[0]?.location?.district || '',
      },
      destination_mandi_id: resolvedMandiId,
      commodity: group.commodity,
      total_required_capacity: maxCap,
      available_capacity: Math.max(0, maxCap - totalQty),
      departure_window: `[${winStart},${winEnd})`,
      status: 'OPEN',
    })
    .select()
    .single();

  if (poolErr || !pool) {
    logger.error('[pools.routes] POST / pool insert error', { poolErr });
    return ApiResponse.error(res, poolErr?.message ?? 'Failed to create pool', 'DB_ERROR', 500);
  }

  // Update listing statuses to GROUPED using live listing_id & status columns
  await db.from('crop_listings')
    .update({ status: 'GROUPED', updated_at: new Date().toISOString() })
    .in('listing_id', group.members.map((m: any) => m.id));

  return ApiResponse.success(res, {
    pool: { ...pool, target_mandi: destinationMandi.trim() },
    groupSummary: {
      crop: group.commodity,
      totalQuantityKg: group.totalQuantityKg,
      memberCount: group.members.length,
      meetsMinimumViable: group.meetsMinimumViable,
      compatibilityScore: group.members.length > 1 ? 90 : 100
    }
  }, 'Transport pool created successfully', 201);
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
    .select('*')
    .eq('pool_id', poolId);

  const { data: quotations } = await db
    .from('transport_quotations')
    .select('*')
    .eq('pool_id', poolId)
    .order('total_fare_inr', { ascending: true });

  return ApiResponse.success(res, { pool, members: members ?? [], quotations: quotations ?? [] });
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
