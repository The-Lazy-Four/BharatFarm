/**
 * Sales Routes — /api/sales
 *
 * Record actual sales, track farmer payouts, and log decision outcomes
 * in the RL-ready decision_logs table.
 *
 * Status: IMPLEMENTED AND DB-BACKED
 */

import { Router, Response } from 'express';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { getSupabaseAdminClient } from '../config/supabase.js';
import { BookingLifecycleService } from '../services/logistics/bookingLifecycle.service.js';
import { logger } from '../utils/logger.js';

const router = Router();
router.use(authenticateToken);

// ──────────────────────────────────────────────────────────
// RECORD ACTUAL SALE
// ──────────────────────────────────────────────────────────

/**
 * POST /api/sales
 * Record an actual mandi sale outcome.
 * Body: {
 *   bookingId?, listingId, mandiName, commodity,
 *   actualQuantityKg, actualPricePerKg,
 *   actualTransportCostInr, estimatedPricePerKg?,
 *   estimatedTransportCostInr?, mandiDistrict?, notes?
 * }
 */
router.post('/', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const {
    bookingId,
    listingId,
    mandiName,
    commodity,
    actualQuantityKg,
    actualPricePerKg,
    actualTransportCostInr,
    estimatedPricePerKg,
    estimatedTransportCostInr,
    mandiDistrict,
    notes
  } = req.body;

  if (!mandiName || !commodity || !actualQuantityKg || !actualPricePerKg || actualTransportCostInr === undefined) {
    return ApiResponse.error(
      res,
      'mandiName, commodity, actualQuantityKg, actualPricePerKg, and actualTransportCostInr are required',
      'BAD_REQUEST', 400
    );
  }

  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const qtyKg = Number(actualQuantityKg);
  const pricePerKg = Number(actualPricePerKg);
  if (
    actualPricePerKg === '' ||
    typeof actualPricePerKg === 'boolean' ||
    !Number.isFinite(pricePerKg) ||
    pricePerKg <= 0 ||
    pricePerKg > 100000
  ) {
    return ApiResponse.error(
      res,
      'actualPricePerKg must be a finite number > 0 and <= 100000',
      'BAD_REQUEST', 400
    );
  }
  const transportCost = Number(actualTransportCostInr);
  const grossRevenue = qtyKg * pricePerKg;
  const netRevenue = grossRevenue - transportCost;

  const { data: sale, error: saleErr } = await db
    .from('sale_records')
    .insert({
      farmer_user_id: userId,
      booking_id: bookingId ?? null,
      listing_id: listingId ?? null,
      mandi_name: mandiName.trim(),
      mandi_district: mandiDistrict?.trim() ?? null,
      commodity: commodity.trim(),
      actual_quantity_kg: qtyKg,
      actual_price_per_kg: pricePerKg,
      gross_revenue_inr: grossRevenue,
      actual_transport_cost_inr: transportCost,
      net_revenue_inr: netRevenue,
      estimated_price_per_kg: estimatedPricePerKg ? Number(estimatedPricePerKg) : null,
      estimated_transport_cost_inr: estimatedTransportCostInr ? Number(estimatedTransportCostInr) : null,
      notes: notes ?? null,
      sale_status: 'COMPLETED'
    })
    .select()
    .single();

  if (saleErr) {
    logger.error('[sales.routes] POST / error', { saleErr });
    return ApiResponse.error(res, saleErr.message, 'DB_ERROR', 500);
  }

  // Write RL-ready decision log entry if estimated values are available
  if (estimatedPricePerKg && estimatedTransportCostInr) {
    try {
      const outcome = BookingLifecycleService.computeActualSaleOutcome({
        estimatedQuantityKg: qtyKg,
        actualQuantitySoldKg: qtyKg,
        estimatedSellingPricePerKg: Number(estimatedPricePerKg),
        actualSellingPricePerKg: pricePerKg,
        estimatedTransportCostInr: Number(estimatedTransportCostInr),
        actualTransportCostInr: transportCost,
        loadingUnloadingInr: 0,
        marketFeesInr: 0,
        packagingCostInr: 0,
        estimatedNetReturnInr: (Number(estimatedPricePerKg) * qtyKg) - Number(estimatedTransportCostInr)
      });

      await db.from('decision_logs').insert({
        actor_user_id: userId,
        decision_type: 'SALE_OUTCOME',
        reference_id: (sale as any).id,
        estimated_outcome: JSON.stringify({
          pricePerKg: estimatedPricePerKg,
          transportCostInr: estimatedTransportCostInr,
          netRevenueInr: (Number(estimatedPricePerKg) * qtyKg) - Number(estimatedTransportCostInr)
        }),
        actual_outcome: JSON.stringify({
          pricePerKg: actualPricePerKg,
          transportCostInr: actualTransportCostInr,
          netRevenueInr: netRevenue
        }),
        variance_summary: JSON.stringify(outcome),
        commodity,
        mandi_name: mandiName,
        quantity_kg: qtyKg
      });
    } catch (logErr: any) {
      logger.warn('[sales.routes] decision_log insert failed (non-fatal)', { message: logErr?.message });
    }
  }

  // Update booking status if bookingId is provided
  if (bookingId) {
    await db.from('transport_bookings')
      .update({ booking_status: 'COMPLETED', updated_at: new Date().toISOString() })
      .eq('id', bookingId)
      .eq('organizer_user_id', userId);
  }

  return ApiResponse.success(res, sale, 'Sale recorded successfully', 201);
}));

// ──────────────────────────────────────────────────────────
// LIST SALES
// ──────────────────────────────────────────────────────────

/**
 * GET /api/sales
 * List all sales for the authenticated farmer.
 */
router.get('/', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  const { data, error } = await db
    .from('sale_records')
    .select('*')
    .eq('farmer_user_id', userId)
    .order('created_at', { ascending: false });

  if (error) return ApiResponse.error(res, error.message, 'DB_ERROR', 500);

  return ApiResponse.success(res, data ?? []);
}));

// ──────────────────────────────────────────────────────────
// FARMER PAYOUT
// ──────────────────────────────────────────────────────────

/**
 * POST /api/sales/:saleId/payout
 * Record the actual payout received by the farmer.
 */
router.post('/:saleId/payout', asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const { saleId } = req.params;
  const { amountInr, paymentMethod, paymentDate, notes } = req.body;

  if (!amountInr) {
    return ApiResponse.error(res, 'amountInr is required', 'BAD_REQUEST', 400);
  }

  const db = getSupabaseAdminClient();
  if (!db) return ApiResponse.error(res, 'Database unavailable', 'SERVER_ERROR', 503);

  // Verify sale ownership
  const { data: sale } = await db
    .from('sale_records')
    .select('id')
    .eq('id', saleId)
    .eq('farmer_user_id', userId)
    .maybeSingle();

  if (!sale) return ApiResponse.error(res, 'Sale record not found or not yours', 'NOT_FOUND', 404);

  const { data, error } = await db
    .from('farmer_payouts')
    .insert({
      farmer_user_id: userId,
      sale_record_id: saleId,
      amount_inr: Number(amountInr),
      payment_method: paymentMethod ?? 'CASH',
      payment_date: paymentDate ?? new Date().toISOString().split('T')[0],
      notes: notes ?? null,
      payout_status: 'PAID'
    })
    .select()
    .single();

  if (error) {
    logger.error('[sales.routes] POST /:saleId/payout error', { error });
    return ApiResponse.error(res, error.message, 'DB_ERROR', 500);
  }

  return ApiResponse.success(res, data, 'Payout recorded successfully', 201);
}));

export default router;
