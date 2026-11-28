/**
 * Transporter Routes — /api/transporter
 *
 * Supabase-backed transporter registration, vehicle management, and
 * quotation workflows.
 *
 * Status: IMPLEMENTED AND DB-BACKED
 */

import { Router, Response } from 'express';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { getSupabaseAdminClient } from '../config/supabase.js';
import { logger } from '../utils/logger.js';

const router = Router();
router.use(authenticateToken);

// ──────────────────────────────────────────────────────────
// TRANSPORTER PROFILE REGISTRATION
// ──────────────────────────────────────────────────────────

/**
 * POST /api/transporter/register
 * Register or update a transporter provider profile.
 */
router.post('/register', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const {
    businessName, ownerName, phone, email, district, state,
    panNumber, gstNumber, operatingRoutes
  } = req.body;

  if (!businessName || !ownerName || !phone || !district || !state) {
    return ApiResponse.error(res, 'businessName, ownerName, phone, district, and state are required', 'BAD_REQUEST', 400);
  }

  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data, error } = await db
    .from('transport_provider_profiles')
    .upsert({
      user_id: userId,
      business_name: businessName.trim(),
      owner_name: ownerName.trim(),
      phone: phone.trim(),
      email: email?.trim() ?? null,
      district: district.trim(),
      state: state.trim(),
      pan_number: panNumber?.trim() ?? null,
      gst_number: gstNumber?.trim() ?? null,
      operating_routes: operatingRoutes ?? null,
      verification_status: 'PENDING',
      updated_at: new Date().toISOString()
    }, { onConflict: 'user_id' })
    .select()
    .single();

  if (error) {
    logger.error('[transporter.routes] POST /register error', { error });
    return ApiResponse.error(res, error.message, 'DB_ERROR', 500);
  }

  return ApiResponse.success(res, data, 'Transporter profile registered. Verification is pending.', 201);
}));

/**
 * GET /api/transporter/profile
 * Get own transporter profile.
 */
router.get('/profile', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data, error } = await db
    .from('transport_provider_profiles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) return ApiResponse.error(res, error.message, 'DB_ERROR', 500);
  if (!data) return ApiResponse.error(res, 'Transporter profile not found. Please register first.', 'NOT_FOUND', 404);

  return ApiResponse.success(res, data);
}));

// ──────────────────────────────────────────────────────────
// VEHICLES
// ──────────────────────────────────────────────────────────

/**
 * POST /api/transporter/vehicles
 * Register a vehicle under the authenticated transporter.
 */
router.post('/vehicles', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const {
    registrationNumber, vehicleType, payloadCapacityKg,
    bodyType, manufactureYear, model, insuranceValid
  } = req.body;

  if (!registrationNumber || !vehicleType || !payloadCapacityKg) {
    return ApiResponse.error(res, 'registrationNumber, vehicleType, and payloadCapacityKg are required', 'BAD_REQUEST', 400);
  }

  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  // Verify transporter profile exists
  const { data: profile } = await db
    .from('transport_provider_profiles')
    .select('id')
    .eq('user_id', userId)
    .maybeSingle();

  if (!profile) {
    return ApiResponse.error(res, 'Register as a transporter first (POST /api/transporter/register)', 'PRECONDITION_FAILED', 422);
  }

  const { data, error } = await db
    .from('transport_vehicles')
    .insert({
      provider_id: profile.id,
      registration_number: registrationNumber.trim().toUpperCase(),
      vehicle_type: vehicleType.trim(),
      payload_capacity_kg: Number(payloadCapacityKg),
      body_type: bodyType?.trim() ?? null,
      manufacture_year: manufactureYear ? Number(manufactureYear) : null,
      model: model?.trim() ?? null,
      insurance_valid_until: insuranceValid ?? null,
      vehicle_status: 'AVAILABLE'
    })
    .select()
    .single();

  if (error) {
    logger.error('[transporter.routes] POST /vehicles error', { error });
    return ApiResponse.error(res, error.message, 'DB_ERROR', 500);
  }

  return ApiResponse.success(res, data, 'Vehicle registered successfully', 201);
}));

/**
 * GET /api/transporter/vehicles
 * List all vehicles registered by the authenticated transporter.
 */
router.get('/vehicles', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data: profile } = await db
    .from('transport_provider_profiles')
    .select('id')
    .eq('user_id', userId)
    .maybeSingle();

  if (!profile) return ApiResponse.success(res, [], 'No vehicles found (register as transporter first)');

  const { data, error } = await db
    .from('transport_vehicles')
    .select('*')
    .eq('provider_id', profile.id)
    .order('created_at', { ascending: false });

  if (error) return ApiResponse.error(res, error.message, 'DB_ERROR', 500);

  return ApiResponse.success(res, data ?? []);
}));

// ──────────────────────────────────────────────────────────
// QUOTATIONS
// ──────────────────────────────────────────────────────────

/**
 * POST /api/transporter/quotations
 * Submit a price quotation for a transport pool.
 */
router.post('/quotations', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const {
    poolId, vehicleId, totalFareInr, advanceAmountInr,
    estimatedPickupDate, notes
  } = req.body;

  if (!poolId || !vehicleId || !totalFareInr) {
    return ApiResponse.error(res, 'poolId, vehicleId, and totalFareInr are required', 'BAD_REQUEST', 400);
  }

  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  // Verify vehicle belongs to this transporter
  const { data: profile } = await db
    .from('transport_provider_profiles')
    .select('id')
    .eq('user_id', userId)
    .maybeSingle();

  if (!profile) return ApiResponse.error(res, 'Transporter profile required', 'PRECONDITION_FAILED', 422);

  const { data: vehicle } = await db
    .from('transport_vehicles')
    .select('id, payload_capacity_kg')
    .eq('id', vehicleId)
    .eq('provider_id', profile.id)
    .maybeSingle();

  if (!vehicle) return ApiResponse.error(res, 'Vehicle not found or not owned by you', 'NOT_FOUND', 404);

  const { data, error } = await db
    .from('transport_quotations')
    .insert({
      pool_id: poolId,
      provider_id: profile.id,
      vehicle_id: vehicleId,
      total_fare_inr: Number(totalFareInr),
      advance_amount_inr: advanceAmountInr ? Number(advanceAmountInr) : null,
      estimated_pickup_date: estimatedPickupDate ?? null,
      notes: notes ?? null,
      quotation_status: 'SUBMITTED'
    })
    .select()
    .single();

  if (error) {
    logger.error('[transporter.routes] POST /quotations error', { error });
    return ApiResponse.error(res, error.message, 'DB_ERROR', 500);
  }

  return ApiResponse.success(res, data, 'Quotation submitted successfully', 201);
}));

/**
 * GET /api/transporter/quotations
 * List all quotations submitted by the authenticated transporter.
 */
router.get('/quotations', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data: profile } = await db
    .from('transport_provider_profiles')
    .select('id')
    .eq('user_id', userId)
    .maybeSingle();

  if (!profile) return ApiResponse.success(res, []);

  const { data, error } = await db
    .from('transport_quotations')
    .select('*')
    .eq('provider_id', profile.id)
    .order('created_at', { ascending: false });

  if (error) return ApiResponse.error(res, error.message, 'DB_ERROR', 500);

  return ApiResponse.success(res, data ?? []);
}));

/**
 * PATCH /api/transporter/quotations/:id/respond
 * Accept or reject a booking that was awarded to this quotation.
 * action: 'ACCEPT' | 'REJECT'
 */
router.patch('/quotations/:id/respond', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const { id } = req.params;
  const { action } = req.body;

  if (action !== 'ACCEPT' && action !== 'REJECT') {
    return ApiResponse.error(res, 'action must be ACCEPT or REJECT', 'BAD_REQUEST', 400);
  }

  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data: profile } = await db
    .from('transport_provider_profiles')
    .select('id')
    .eq('user_id', userId)
    .maybeSingle();

  if (!profile) return ApiResponse.error(res, 'Transporter profile required', 'PRECONDITION_FAILED', 422);

  const { data: quotation, error: fetchErr } = await db
    .from('transport_quotations')
    .select('id, quotation_status')
    .eq('id', id)
    .eq('provider_id', profile.id)
    .maybeSingle();

  if (fetchErr || !quotation) return ApiResponse.error(res, 'Quotation not found or not yours', 'NOT_FOUND', 404);

  const newStatus = action === 'ACCEPT' ? 'TRANSPORTER_ACCEPTED' : 'TRANSPORTER_REJECTED';

  const { data, error } = await db
    .from('transport_quotations')
    .update({ quotation_status: newStatus, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single();

  if (error) return ApiResponse.error(res, error.message, 'DB_ERROR', 500);

  return ApiResponse.success(res, data, `Quotation ${action.toLowerCase()}ed`);
}));

export default router;
