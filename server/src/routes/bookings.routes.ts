import { Router, Request, Response } from 'express';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { getSupabaseAdminClient } from '../config/supabase.js';
import { TestModePaymentProvider } from '../services/payment/paymentProvider.js';

const router = Router();
const paymentProvider = new TestModePaymentProvider();

/** POST /api/payments/webhook — verified signature only, calls confirm_booking_paid via service_role */
router.post('/payments/webhook', asyncHandler(async (req: Request, res: Response) => {
  const signature = String(req.headers['x-payment-signature'] || '');
  const rawBody = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {});

  let event;
  try {
    event = paymentProvider.verifyWebhook(rawBody, signature);
  } catch (err: any) {
    return ApiResponse.error(res, err?.message || 'Invalid webhook signature', 'UNAUTHORIZED', 401);
  }

  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data, error } = await db.rpc('confirm_booking_paid', {
    p_booking_id: event.bookingId,
    p_provider_event_id: event.providerEventId,
  });

  if (error) {
    return ApiResponse.error(res, error.message, 'DB_ERROR', 400);
  }
  return ApiResponse.success(res, data);
}));

router.use(authenticateToken);

/** GET /api/bookings/mine */
router.get('/bookings/mine', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data, error } = await db
    .from('pool_bookings')
    .select('*')
    .eq('farmer_user_id', req.user!.id)
    .order('created_at', { ascending: false });

  if (error) return ApiResponse.error(res, error.message, 'DB_ERROR', 500);
  return ApiResponse.success(res, data ?? []);
}));

/** GET /api/bookings/:id */
router.get('/bookings/:id', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data, error } = await db
    .from('pool_bookings')
    .select('*')
    .eq('booking_id', req.params.id)
    .eq('farmer_user_id', req.user!.id)
    .maybeSingle();

  if (error) return ApiResponse.error(res, error.message, 'DB_ERROR', 500);
  if (!data) return ApiResponse.error(res, 'Booking not found', 'NOT_FOUND', 404);
  return ApiResponse.success(res, data);
}));

/** POST /api/bookings/:id/cancel */
router.post('/bookings/:id/cancel', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data, error } = await db.rpc('cancel_booking', {
    p_booking_id: req.params.id,
    p_reason: req.body?.reason ? String(req.body.reason) : 'USER_CANCELLED',
  });

  if (error) return ApiResponse.error(res, error.message, 'DB_ERROR', 400);
  return ApiResponse.success(res, data);
}));

/** POST /api/payments/create-order (TEST MODE) */
router.post('/payments/create-order', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { bookingId } = req.body ?? {};
  if (!bookingId) return ApiResponse.error(res, 'bookingId is required', 'BAD_REQUEST', 400);

  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data: booking, error } = await db
    .from('pool_bookings')
    .select('booking_id, farmer_user_id, status, advance_paise')
    .eq('booking_id', bookingId)
    .eq('farmer_user_id', req.user!.id)
    .maybeSingle();

  if (error || !booking) return ApiResponse.error(res, 'Booking not found', 'NOT_FOUND', 404);
  if (booking.status !== 'pending_payment') {
    return ApiResponse.error(res, 'Booking is not pending payment', 'BAD_REQUEST', 400);
  }

  const order = await paymentProvider.createOrder(booking.booking_id, booking.advance_paise);
  return ApiResponse.success(res, order);
}));

/** GET /api/notifications */
router.get('/notifications', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data, error } = await db
    .from('notifications')
    .select('*')
    .eq('user_id', req.user!.id)
    .order('created_at', { ascending: false })
    .limit(30);

  if (error) return ApiResponse.error(res, error.message, 'DB_ERROR', 500);
  return ApiResponse.success(res, data ?? []);
}));

/** POST /api/notifications/:id/read */
router.post('/notifications/:id/read', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data, error } = await db
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', req.params.id)
    .eq('user_id', req.user!.id)
    .select()
    .maybeSingle();

  if (error) return ApiResponse.error(res, error.message, 'DB_ERROR', 500);
  return ApiResponse.success(res, data);
}));

export default router;
