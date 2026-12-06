/**
 * Farmer Routes — /api/farmer
 *
 * Supabase-backed CRUD for farmer farms and crop listings.
 * All routes require a valid Supabase auth token (authenticateToken middleware).
 *
 * Status: IMPLEMENTED AND DB-BACKED
 */

import { Router, Response } from 'express';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { getSupabaseAdminClient } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { CropListingService, QuantityUnit } from '../services/logistics/cropListing.service.js';

const router = Router();
router.use(authenticateToken);

// ──────────────────────────────────────────────────────────
// FARMS
// ──────────────────────────────────────────────────────────

/**
 * POST /api/farmer/farms
 * Create a new farm record for the authenticated farmer.
 */
router.post('/farms', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const { name, district, state, village, areaAcres, latitude, longitude, primaryCrops } = req.body;

  if (!name || !district || !state) {
    return ApiResponse.error(res, 'name, district, and state are required', 'BAD_REQUEST', 400);
  }
  const numericLatitude = Number(latitude);
  const numericLongitude = Number(longitude);
  const numericArea = Number(areaAcres);
  if (!Number.isFinite(numericLatitude) || numericLatitude < -90 || numericLatitude > 90 || !Number.isFinite(numericLongitude) || numericLongitude < -180 || numericLongitude > 180) {
    return ApiResponse.error(res, 'A valid farm GPS location is required', 'BAD_REQUEST', 400);
  }
  if (!Number.isFinite(numericArea) || numericArea <= 0) {
    return ApiResponse.error(res, 'Farm area must be greater than zero', 'BAD_REQUEST', 400);
  }

  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data, error } = await db
    .from('farmer_farms')
    .insert({
      farmer_user_id: userId,
      farm_name: name,
      district: district.trim(),
      state: state.trim(),
      village: village?.trim() ?? null,
      total_area_acres: numericArea,
      latitude: numericLatitude,
      longitude: numericLongitude,
      primary_crops: primaryCrops ?? null
    })
    .select()
    .single();

  if (error) {
    logger.error('[farmer.routes] POST /farms error', { error });
    return ApiResponse.error(res, error.message, 'DB_ERROR', 500);
  }

  return ApiResponse.success(res, data, 'Farm created successfully', 201);
}));

/**
 * GET /api/farmer/farms
 * List all farms owned by the authenticated farmer.
 */
router.get('/farms', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data, error } = await db
    .from('farmer_farms')
    .select('*')
    .eq('farmer_user_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    logger.error('[farmer.routes] GET /farms error', { error });
    return ApiResponse.error(res, error.message, 'DB_ERROR', 500);
  }

  return ApiResponse.success(res, data ?? []);
}));

// ──────────────────────────────────────────────────────────
// CROP LISTINGS
// ──────────────────────────────────────────────────────────

/**
 * POST /api/farmer/listings
 * Create a new crop listing for selling.
 */
router.post('/listings', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const {
    farmId,
    cropName,
    quantityKg,
    expectedPricePerKg,
    availabilityDate,
    district,
    state,
    village,
    latitude,
    longitude,
    notes
  } = req.body;

  if (!cropName || !quantityKg || !expectedPricePerKg || !district || !state) {
    return ApiResponse.error(res, 'cropName, quantityKg, expectedPricePerKg, district, and state are required', 'BAD_REQUEST', 400);
  }
  if (Number(quantityKg) <= 0 || Number(expectedPricePerKg) <= 0) {
    return ApiResponse.error(res, 'Quantity and price must be positive', 'BAD_REQUEST', 400);
  }

  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  // Resolve and validate farm ownership server-side from farmer_farms
  let resolvedFarmId: string | null = null;
  if (farmId) {
    const { data: farm, error: farmErr } = await db
      .from('farmer_farms')
      .select('farm_id')
      .eq('farm_id', farmId)
      .eq('farmer_user_id', userId)
      .maybeSingle();
    if (farmErr || !farm) {
      return ApiResponse.error(res, 'Farm not found or not owned by you', 'NOT_FOUND', 404);
    }
    resolvedFarmId = farm.farm_id;
  } else {
    const { data: farm, error: farmErr } = await db
      .from('farmer_farms')
      .select('farm_id')
      .eq('farmer_user_id', userId)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();
    if (farmErr) {
      return ApiResponse.error(res, farmErr.message, 'DB_ERROR', 500);
    }
    if (farm) {
      resolvedFarmId = farm.farm_id;
    } else {
      const { data: createdFarm, error: createFarmErr } = await db
        .from('farmer_farms')
        .insert({
          farmer_user_id: userId,
          farm_name: `${req.user?.fullName || 'Farmer'} Farm`,
          village: (req.body.pickupLocation || village || district).trim(),
          district: district.trim(),
          state: state.trim(),
          latitude: latitude ? Number(latitude) : 22.9868,
          longitude: longitude ? Number(longitude) : 87.8550,
          total_area_acres: 1,
        })
        .select('farm_id')
        .single();
      if (createFarmErr || !createdFarm) {
        return ApiResponse.error(res, createFarmErr?.message || 'Could not create farm record', 'DB_ERROR', 500);
      }
      resolvedFarmId = createdFarm.farm_id;
    }
  }

  const now = new Date();
  const availStart = availabilityDate ? new Date(availabilityDate) : now;
  const availEnd = new Date(availStart.getTime() + 7 * 24 * 60 * 60 * 1000);
  const qtyKg = Number(quantityKg);

  const { data, error } = await db
    .from('crop_listings')
    .insert({
      farmer_user_id: userId,
      farm_id: resolvedFarmId,
      commodity: cropName.trim(),
      variety: req.body.variety?.trim() || 'Standard',
      grade: req.body.grade?.trim() || 'FAQ',
      available_quantity_kg: qtyKg,
      remaining_quantity_kg: qtyKg,
      pickup_window_start: availStart.toISOString(),
      pickup_window_end: availEnd.toISOString(),
      farmgate_offer_per_kg: Number(expectedPricePerKg),
      status: 'ACTIVE',
    })
    .select()
    .single();

  if (error) {
    logger.error('[farmer.routes] POST /listings error', { error });
    return ApiResponse.error(res, error.message, 'DB_ERROR', 500);
  }

  return ApiResponse.success(res, data, 'Crop listing created successfully', 201);
}));

/**
 * GET /api/farmer/listings
 * List all crop listings by the authenticated farmer.
 */
router.get('/listings', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data, error } = await db
    .from('crop_listings')
    .select('*')
    .eq('farmer_user_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    logger.error('[farmer.routes] GET /listings error', { error });
    return ApiResponse.error(res, error.message, 'DB_ERROR', 500);
  }

  return ApiResponse.success(res, data ?? []);
}));

/**
 * PATCH /api/farmer/listings/:id
 * Update status or quantity of a crop listing owned by the authenticated farmer.
 */
router.patch('/listings/:id', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const { id } = req.params;
  const { status, remainingQuantityKg, expectedPricePerKg, notes } = req.body;

  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  // Verify ownership
  const { data: existing, error: fetchErr } = await db
    .from('crop_listings')
    .select('id')
    .eq('id', id)
    .eq('farmer_user_id', userId)
    .maybeSingle();

  if (fetchErr || !existing) {
    return ApiResponse.error(res, 'Listing not found or not owned by you', 'NOT_FOUND', 404);
  }

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (status) updates['listing_status'] = status;
  if (remainingQuantityKg !== undefined) updates['remaining_quantity_kg'] = Number(remainingQuantityKg);
  if (expectedPricePerKg !== undefined) updates['expected_price_per_kg'] = Number(expectedPricePerKg);
  if (notes !== undefined) updates['notes'] = notes;

  const { data, error } = await db
    .from('crop_listings')
    .update(updates)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    logger.error('[farmer.routes] PATCH /listings/:id error', { error });
    return ApiResponse.error(res, error.message, 'DB_ERROR', 500);
  }

  return ApiResponse.success(res, data, 'Listing updated successfully');
}));

/**
 * DELETE /api/farmer/listings/:id
 * Cancel a crop listing (soft delete via status=CANCELLED).
 */
router.delete('/listings/:id', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const { id } = req.params;

  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data: existing, error: fetchErr } = await db
    .from('crop_listings')
    .select('id, listing_status')
    .eq('id', id)
    .eq('farmer_user_id', userId)
    .maybeSingle();

  if (fetchErr || !existing) {
    return ApiResponse.error(res, 'Listing not found or not owned by you', 'NOT_FOUND', 404);
  }

  const { error } = await db
    .from('crop_listings')
    .update({ listing_status: 'CANCELLED', updated_at: new Date().toISOString() })
    .eq('id', id);

  if (error) {
    logger.error('[farmer.routes] DELETE /listings/:id error', { error });
    return ApiResponse.error(res, error.message, 'DB_ERROR', 500);
  }

  return ApiResponse.success(res, { id, status: 'CANCELLED' }, 'Listing cancelled successfully');
}));

/**
 * POST /api/farmer/listings/:id/cancel
 * Cancel a crop listing owned by the authenticated farmer.
 */
router.post('/listings/:id/cancel', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const { id } = req.params;

  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data: existing, error: fetchErr } = await db
    .from('crop_listings')
    .select('listing_id, status')
    .eq('listing_id', id)
    .eq('farmer_user_id', userId)
    .maybeSingle();

  if (fetchErr || !existing) {
    return ApiResponse.error(res, 'Listing not found or not owned by you', 'NOT_FOUND', 404);
  }

  if (!CropListingService.canTransition(existing.status as any, 'CANCELLED')) {
    return ApiResponse.error(res, `Cannot cancel listing in status ${existing.status}`, 'INVALID_TRANSITION', 400);
  }

  const { data, error } = await db
    .from('crop_listings')
    .update({ status: 'CANCELLED', updated_at: new Date().toISOString() })
    .eq('listing_id', id)
    .eq('farmer_user_id', userId)
    .select()
    .single();

  if (error) {
    return ApiResponse.error(res, error.message, 'DB_ERROR', 500);
  }

  return ApiResponse.success(res, data, 'Listing cancelled successfully');
}));

export default router;
