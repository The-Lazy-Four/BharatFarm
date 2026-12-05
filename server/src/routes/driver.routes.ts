import { Router, Response } from 'express';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { getSupabaseAdminClient } from '../config/supabase.js';

const router = Router();
router.use(authenticateToken);

const lastHeartbeatMap = new Map<string, number>();

function driverDbError(res: Response, error: { code?: string; message?: string }) {
  const missingSchema = error.code === 'PGRST205' || error.code === '42P01'
    || /schema cache|does not exist/i.test(error.message || '');
  return ApiResponse.error(
    res,
    missingSchema ? 'Driver registration is not set up yet. Apply the latest Supabase migrations, then retry.' : 'Could not load driver data. Please try again.',
    missingSchema ? 'DRIVER_SCHEMA_NOT_READY' : 'DB_ERROR',
    missingSchema ? 503 : 500,
  );
}

/** GET /api/driver/profile */
router.get('/profile', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);
  const { data, error } = await db.from('driver_profiles').select('*').eq('driver_id', req.user!.id).maybeSingle();
  if (error) return driverDbError(res, error);
  return ApiResponse.success(res, data);
}));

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
  const maxCapacity = Number(maxCapacityKg);
  const radius = Number(serviceRadiusKm || 50);
  if (!Number.isFinite(maxCapacity) || maxCapacity <= 0 || !Number.isFinite(radius) || radius <= 0 || radius > 500) {
    return ApiResponse.error(res, 'Capacity and service radius must be valid positive numbers', 'BAD_REQUEST', 400);
  }

  const { data, error } = await db
    .from('driver_profiles')
    .upsert({
      driver_id: userId,
      user_id: userId,
      full_name: String(name).trim(),
      name: String(name).trim(),
      phone: String(phone).trim(),
      vehicle_type: String(vehicleType).trim(),
      registration_number: String(registrationNumber).trim(),
      max_capacity_kg: maxCapacity,
      service_radius_km: radius,
      verification_status: autoApprove ? 'VERIFIED' : 'PENDING',
      updated_at: new Date().toISOString(),
    }, { onConflict: 'driver_id' })
    .select()
    .single();

  if (error) return driverDbError(res, error);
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
  if (isOnline && (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180)) {
    return ApiResponse.error(res, 'Share a valid GPS position before going online', 'BAD_REQUEST', 400);
  }
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);
  if (isOnline) {
    const { data: profile, error: profileError } = await db.from('driver_profiles')
      .select('verification_status, is_test, is_demo').eq('driver_id', userId).maybeSingle();
    if (profileError) return driverDbError(res, profileError);
    if (!profile) return ApiResponse.error(res, 'Register as a driver before going online', 'NOT_FOUND', 404);
    if (!['verified', 'approved'].includes(String(profile.verification_status || '').toLowerCase())) {
      return ApiResponse.error(res, 'Driver verification must be approved before going online', 'PRECONDITION_FAILED', 422);
    }
    if (process.env.NODE_ENV === 'production' && ((profile as any).is_test || (profile as any).is_demo)) {
      return ApiResponse.error(res, 'Demo drivers cannot go online in production', 'FORBIDDEN', 403);
    }
  }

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

  if (error) return driverDbError(res, error);
  if (!data) return ApiResponse.error(res, 'Driver profile not found', 'NOT_FOUND', 404);
  return ApiResponse.success(res, data);
}));

/** GET /api/driver/nearby */
router.get('/nearby', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const minCapacity = Number(req.query.minCapacityKg ?? 0);
  const db = getSupabaseAdminClient();
  if (db) {
    const { data, error } = await db
      .from('driver_profiles')
      .select('driver_id, name, vehicle_type, registration_number, max_capacity_kg, service_radius_km, rating, last_seen_at')
      .eq('verification_status', 'approved')
      .eq('is_online', true)
      .gte('max_capacity_kg', minCapacity)
      .limit(10);

    if (error) return driverDbError(res, error);
    if (data && data.length > 0) {
      return ApiResponse.success(
        res,
        data.map((d: any) => ({
          driverId: d.driver_id,
          name: d.name,
          vehicleType: d.vehicle_type,
          registrationNumber: d.registration_number,
          maxCapacityKg: Number(d.max_capacity_kg),
          rating: Number(d.rating ?? 4.8),
          estimatedCostInr: Math.max(1200, Math.round(minCapacity * 1.4)),
          costLabel: 'Estimated',
          distanceApproxKm: 12,
        }))
      );
    }
    // Demo fixtures are available only after a successful query returned no
    // real drivers. A database/schema failure must never look like live data.
    if (process.env.NODE_ENV === 'production') return ApiResponse.success(res, []);
  } else {
    return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);
  }

  return ApiResponse.success(res, [
    {
      driverId: 'dev-driver-1',
      name: 'Ramesh Mondal (Demo Driver)',
      vehicleType: 'Mini Truck (Tata Ace)',
      registrationNumber: 'WB-30-DEV-101',
      maxCapacityKg: Math.max(1500, minCapacity),
      rating: 4.7,
      estimatedCostInr: Math.max(1200, Math.round(minCapacity * 1.4)),
      costLabel: 'Estimated',
      distanceApproxKm: 8,
      isTest: true,
    },
    {
      driverId: 'dev-driver-2',
      name: 'Suman Roy (Demo Driver)',
      vehicleType: 'Medium Truck (Eicher)',
      registrationNumber: 'WB-32-DEV-202',
      maxCapacityKg: Math.max(5000, minCapacity),
      rating: 4.8,
      estimatedCostInr: Math.max(1800, Math.round(minCapacity * 1.6)),
      costLabel: 'Estimated',
      distanceApproxKm: 14,
      isTest: true,
    },
  ]);
}));

/** GET /api/driver/requests */
router.get('/requests', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  await db.from('driver_pool_requests')
    .update({ status: 'expired', updated_at: new Date().toISOString() })
    .eq('driver_id', req.user!.id).eq('status', 'pending').lte('expires_at', new Date().toISOString());

  const { data, error } = await db
    .from('driver_pool_requests')
    .select('request_id, pool_id, status, expires_at, created_at, updated_at')
    .eq('driver_id', req.user!.id)
    .order('created_at', { ascending: false });

  if (error) return driverDbError(res, error);
  const poolIds = [...new Set((data ?? []).map((request: any) => request.pool_id))];
  const { data: pools } = poolIds.length
    ? await db.from('pool_public_summary').select('*').in('pool_id', poolIds)
    : { data: [] };
  const poolById = new Map((pools ?? []).map((pool: any) => [pool.pool_id, pool]));
  return ApiResponse.success(res, (data ?? []).map((request: any) => ({ ...request, pool: poolById.get(request.pool_id) ?? null })));
}));

/** GET /api/driver/trips */
router.get('/trips', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);
  const { data, error } = await db.from('driver_pool_requests')
    .select('request_id, pool_id, status, expires_at, created_at, updated_at')
    .eq('driver_id', req.user!.id).eq('status', 'accepted').order('updated_at', { ascending: false });
  if (error) return driverDbError(res, error);
  const poolIds = [...new Set((data ?? []).map((request: any) => request.pool_id))];
  const { data: pools } = poolIds.length
    ? await db.from('pool_public_summary').select('*').in('pool_id', poolIds)
    : { data: [] };
  const poolById = new Map((pools ?? []).map((pool: any) => [pool.pool_id, pool]));
  return ApiResponse.success(res, (data ?? []).map((request: any) => ({ ...request, pool: poolById.get(request.pool_id) ?? null })));
}));

/** POST /api/driver/requests/:id/respond */
router.post('/requests/:id/respond', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const accept = Boolean(req.body?.accept);
  const { data, error } = await db.rpc('respond_driver_request_for_user', {
    p_request_id: req.params.id,
    p_accept: accept,
    p_driver_id: req.user!.id,
    p_production: process.env.NODE_ENV === 'production',
  });

  if (error) {
    return ApiResponse.error(res, error.message, 'CONFLICT', 409);
  }
  if ((data as any)?.status === 'taken') {
    return ApiResponse.success(res, data, 'Already taken by another driver');
  }
  return ApiResponse.success(res, data);
}));

export default router;
