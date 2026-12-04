import { Router, Response } from 'express';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { getSupabaseAdminClient } from '../config/supabase.js';

const router = Router();
router.use(authenticateToken);

const lastHeartbeatMap = new Map<string, number>();

/** POST /api/driver/register */
router.post('/register', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const { name, phone, vehicleType, registrationNumber, maxCapacityKg, serviceRadiusKm } = req.body ?? {};
  if (!name || !phone || !vehicleType || !registrationNumber || !maxCapacityKg) {
    return ApiResponse.error(res, 'name, phone, vehicleType, registrationNumber, and maxCapacityKg are required', 'BAD_REQUEST', 400);
  }

  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const autoApprove = process.env.NODE_ENV !== 'production' && process.env.DEV_AUTO_APPROVE_DRIVERS === 'true';

  const { data, error } = await db
    .from('driver_profiles')
    .upsert({
      driver_id: userId,
      name: String(name).trim(),
      phone: String(phone).trim(),
      vehicle_type: String(vehicleType).trim(),
      registration_number: String(registrationNumber).trim(),
      max_capacity_kg: Number(maxCapacityKg),
      service_radius_km: Number(serviceRadiusKm || 50),
      verification_status: autoApprove ? 'approved' : 'pending',
      updated_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (error) return ApiResponse.error(res, error.message, 'DB_ERROR', 500);
  return ApiResponse.success(res, data, 'Driver profile saved', 201);
}));

/** POST /api/driver/heartbeat (rate limited, own row only) */
router.post('/heartbeat', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const now = Date.now();
  const prev = lastHeartbeatMap.get(userId) ?? 0;
  if (now - prev < 10_000) {
    return ApiResponse.error(res, 'Heartbeat rate limited; wait 10s', 'RATE_LIMITED', 429);
  }
  lastHeartbeatMap.set(userId, now);

  const { isOnline, lat, lng } = req.body ?? {};
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data, error } = await db
    .from('driver_profiles')
    .update({
      is_online: Boolean(isOnline),
      last_seen_at: new Date().toISOString(),
      ...(typeof lat === 'number' ? { current_lat: lat } : {}),
      ...(typeof lng === 'number' ? { current_lng: lng } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq('driver_id', userId)
    .select()
    .maybeSingle();

  if (error) return ApiResponse.error(res, error.message, 'DB_ERROR', 500);
  if (!data) return ApiResponse.error(res, 'Driver profile not found', 'NOT_FOUND', 404);
  return ApiResponse.success(res, data);
}));

/** GET /api/driver/requests */
router.get('/requests', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data, error } = await db
    .from('driver_pool_requests')
    .select('*, pool:pool_public_summary(*)')
    .eq('driver_id', req.user!.id)
    .order('created_at', { ascending: false });

  if (error) return ApiResponse.error(res, error.message, 'DB_ERROR', 500);
  return ApiResponse.success(res, data ?? []);
}));

/** POST /api/driver/requests/:id/respond */
router.post('/requests/:id/respond', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const accept = Boolean(req.body?.accept);
  const { data, error } = await db.rpc('respond_driver_request', {
    p_request_id: req.params.id,
    p_accept: accept,
  });

  if (error) {
    return ApiResponse.error(res, error.message, 'CONFLICT', 409);
  }
  return ApiResponse.success(res, data);
}));

export default router;
