import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth.middleware.js';
import { getSupabaseAdminClient } from '../config/supabase.js';

const asyncHandler =
  (fn: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<any>) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req as AuthenticatedRequest, res, next)).catch(next);
  };
import {
  PAYMENT_CONFIG,
  calculateAdvancePaise,
  createProviderOrder,
  verifyWebhookSignature,
} from '../services/logistics/payment.service.js';

const router = Router();
const supabaseAdmin = getSupabaseAdminClient();

const ALLOWED_ROAD_CLASSES = new Set([
  'motorway',
  'trunk',
  'primary',
  'secondary',
  'tertiary',
  'unclassified',
  'residential',
]);

const DEFAULT_SNAP_LIMIT_M = Number(process.env.ROAD_SNAP_LIMIT_METERS ?? 150);

export function generateUniquePoolCode(): string {
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `BF-TP-${year}-${suffix}`;
}

export function toCanonicalKg(qty: number, unit: string): number {
  const u = unit.toLowerCase();
  if (u === 'kg' || u === 'kilogram' || u === 'kilograms') return qty;
  if (u === 'quintal' || u === 'quintals') return qty * 100;
  if (u === 'tonne' || u === 'tonnes' || u === 'ton' || u === 'tons') return qty * 1000;
  throw new Error(`Invalid unit: ${unit}`);
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// 1. Market-specific pool discovery (0-25 km nearby + 25-100 km extended)
router.get(
  '/markets/:marketId/pools',
  authenticateToken,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { marketId } = req.params;
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const radiusKm = Number(req.query.radius ?? 25);
    const extendedRadiusKm = Number(req.query.extendedRadius ?? 100);

    if (!supabaseAdmin) {
      return res.json({ marketId, nearbyPools: [], extendedPools: [], radiusKm, extendedRadiusKm });
    }

    const { data, error } = await supabaseAdmin
      .from('transport_pools')
      .select(
        'id, pool_code, destination_mandi_id, destination_mandi_name, pickup_area, pickup_lat, pickup_lng, crop, vehicle_type, vehicle_capacity_kg, confirmed_qty_kg, reserved_qty_kg, departure_date, estimated_cost_inr, status'
      )
      .eq('destination_mandi_id', marketId)
      .in('status', ['OPEN', 'TRANSPORTER_ACCEPTED']);

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    const nearbyPools: any[] = [];
    const extendedPools: any[] = [];

    for (const p of data || []) {
      const cap = Number(p.vehicle_capacity_kg ?? 0);
      const conf = Number(p.confirmed_qty_kg ?? 0);
      const resv = Number(p.reserved_qty_kg ?? 0);
      const remainingKg = Math.max(0, cap - conf - resv);
      if (remainingKg <= 0) continue;

      const distKm =
        Number.isFinite(lat) && Number.isFinite(lng) && p.pickup_lat != null && p.pickup_lng != null
          ? Math.round(haversineKm(lat, lng, Number(p.pickup_lat), Number(p.pickup_lng)) * 10) / 10
          : null;

      const item = {
        id: p.id,
        poolCode: p.pool_code,
        destinationMandiId: p.destination_mandi_id,
        destinationMandiName: p.destination_mandi_name,
        pickupArea: p.pickup_area,
        distanceKm: distKm,
        distanceLabel: distKm !== null ? `${distKm} km (straight-line)` : 'Distance unavailable',
        departureDate: p.departure_date,
        crop: p.crop,
        vehicleType: p.vehicle_type,
        vehicleCapacityKg: cap,
        confirmedQtyKg: conf,
        reservedQtyKg: resv,
        remainingQtyKg: remainingKg,
        estimatedCostInr: p.estimated_cost_inr,
        status: p.status,
      };

      if (distKm === null || distKm <= radiusKm) {
        nearbyPools.push(item);
      } else if (distKm <= extendedRadiusKm) {
        extendedPools.push(item);
      }
    }

    return res.json({
      marketId,
      radiusKm,
      extendedRadiusKm,
      nearbyPools,
      extendedPools,
    });
  })
);

// 2. Search by unique Pool ID (BF-TP-2026-XXXXXX)
router.get(
  '/pools/by-code/:poolCode',
  authenticateToken,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const poolCode = String(req.params.poolCode || '').trim().toUpperCase();
    if (!poolCode) {
      return res.status(400).json({ error: 'Pool code is required' });
    }
    if (!supabaseAdmin) {
      return res.status(404).json({ error: 'Pool not found' });
    }

    const { data, error } = await supabaseAdmin
      .from('transport_pools')
      .select(
        'id, pool_code, destination_mandi_id, destination_mandi_name, pickup_area, crop, vehicle_type, vehicle_capacity_kg, confirmed_qty_kg, reserved_qty_kg, departure_date, estimated_cost_inr, status, road_validation_status'
      )
      .eq('pool_code', poolCode)
      .maybeSingle();

    if (error || !data) {
      return res.status(404).json({ error: `Pool ${poolCode} not found` });
    }

    const cap = Number(data.vehicle_capacity_kg ?? 0);
    const conf = Number(data.confirmed_qty_kg ?? 0);
    const resv = Number(data.reserved_qty_kg ?? 0);
    const remainingKg = Math.max(0, cap - conf - resv);

    return res.json({
      id: data.id,
      poolCode: data.pool_code,
      destinationMandiId: data.destination_mandi_id,
      destinationMandiName: data.destination_mandi_name,
      pickupArea: data.pickup_area,
      crop: data.crop,
      vehicleType: data.vehicle_type,
      vehicleCapacityKg: cap,
      confirmedQtyKg: conf,
      reservedQtyKg: resv,
      remainingQtyKg: remainingKg,
      departureDate: data.departure_date,
      estimatedCostInr: data.estimated_cost_inr,
      status: data.status,
      roadValidationStatus: data.road_validation_status,
      joinEligible: data.status === 'OPEN' && remainingKg > 0,
    });
  })
);

// 3. RoadAccessService: Validate pickup coordinate against road network & road class
router.post(
  '/validate-pickup',
  authenticateToken,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return res.status(400).json({ valid: false, reason: 'INVALID_COORDINATES' });
    }

    const osrmBase = process.env.OSRM_BASE_URL || 'https://router.project-osrm.org';
    try {
      const resp = await fetch(`${osrmBase}/nearest/v1/driving/${lng},${lat}?number=1`, {
        signal: AbortSignal.timeout(5000),
      });
      if (!resp.ok) {
        return res.status(502).json({ valid: false, reason: 'ROUTING_PROVIDER_UNAVAILABLE' });
      }
      const json: any = await resp.json();
      const wp = json?.waypoints?.[0];
      if (!wp || !Array.isArray(wp.location)) {
        return res.status(422).json({ valid: false, reason: 'NO_NEARBY_ROAD_FOUND' });
      }
      const snapDistanceM = Number(wp.distance ?? 0);
      const snappedLng = Number(wp.location[0]);
      const snappedLat = Number(wp.location[1]);
      const roadName = String(wp.name || 'Unnamed Public Road');
      const roadClass = String(req.body?.roadClass || 'secondary').toLowerCase();

      if (!ALLOWED_ROAD_CLASSES.has(roadClass)) {
        return res.status(422).json({
          valid: false,
          reason: 'INACCESSIBLE_ROAD_CLASS',
          roadClass,
          suggestedPoint: { lat: snappedLat, lng: snappedLng, roadName },
        });
      }

      if (snapDistanceM > DEFAULT_SNAP_LIMIT_M) {
        return res.status(422).json({
          valid: false,
          reason: 'EXCEEDS_SNAP_DISTANCE_LIMIT',
          snapDistanceM: Math.round(snapDistanceM),
          limitM: DEFAULT_SNAP_LIMIT_M,
          suggestedPoint: { lat: snappedLat, lng: snappedLng, roadName },
        });
      }

      return res.json({
        valid: true,
        snappedLat,
        snappedLng,
        roadName,
        roadClass,
        snapDistanceM: Math.round(snapDistanceM * 10) / 10,
        routingProvider: 'osrm',
        validatedAt: new Date().toISOString(),
      });
    } catch {
      return res.status(502).json({ valid: false, reason: 'ROUTING_TIMEOUT' });
    }
  })
);

// 4. Deterministic weighted transporter recommendation
router.get(
  '/recommended-transporters',
  authenticateToken,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const requiredKg = Number(req.query.quantityKg ?? 500);
    const weights = { wd: 0.25, wc: 0.2, wa: 0.15, wr: 0.15, wh: 0.15, wq: 0.1 };

    if (!supabaseAdmin) {
      return res.json({ weights, transporters: [] });
    }

    const { data, error } = await supabaseAdmin
      .from('transporter_profiles')
      .select('id, business_name, verification_status, rating, completed_trips, is_available')
      .eq('verification_status', 'VERIFIED')
      .limit(20);

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    const ranked = (data || []).map((t: any, idx: number) => {
      const dScore = Math.max(0.2, 1 - idx * 0.08);
      const cScore = requiredKg <= 5000 ? 0.9 : 0.6;
      const aScore = t.is_available ? 1.0 : 0.0;
      const rScore = t.rating ? Number(t.rating) / 5.0 : 0.5;
      const hScore = Math.min(1.0, Number(t.completed_trips ?? 0) / 50);
      const qScore = 0.8;
      const totalScore =
        weights.wd * dScore +
        weights.wc * cScore +
        weights.wa * aScore +
        weights.wr * rScore +
        weights.wh * hScore +
        weights.wq * qScore;

      return {
        id: t.id,
        businessName: t.business_name,
        verificationStatus: t.verification_status,
        rating: Number(t.rating ?? 0),
        completedTrips: Number(t.completed_trips ?? 0),
        isAvailable: Boolean(t.is_available),
        score: Math.round(totalScore * 1000) / 1000,
        reason: `${t.is_available ? 'Available' : 'Busy'}, ${t.completed_trips ?? 0} completed trips, verified transporter.`,
      };
    });

    ranked.sort((a: any, b: any) => b.score - a.score);
    return res.json({ weights, transporters: ranked });
  })
);

// 5. Atomic capacity reservation (Join Pool)
router.post(
  '/pools/:poolId/reservations',
  authenticateToken,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const { poolId } = req.params;
    const farmerId = req.user?.id;
    if (!farmerId) return res.status(401).json({ error: 'Unauthorized' });

    const qtyKg = Number(req.body?.quantityKg);
    const idempotencyKey = String(req.body?.idempotencyKey || req.headers['idempotency-key'] || '');
    if (!Number.isFinite(qtyKg) || qtyKg <= 0) {
      return res.status(400).json({ error: 'quantityKg must be > 0' });
    }
    if (!idempotencyKey) {
      return res.status(400).json({ error: 'idempotencyKey is required' });
    }
    if (!supabaseAdmin) {
      return res.status(503).json({ error: 'Database unavailable' });
    }

    const totalAmountPaise = Math.round(qtyKg * 200); // baseline 2 INR/kg
    const advanceAmountPaise = calculateAdvancePaise(totalAmountPaise);
    const expiresAt = new Date(Date.now() + PAYMENT_CONFIG.reservationExpiryMinutes * 60_000).toISOString();

    const { data, error } = await supabaseAdmin.rpc('reserve_pool_capacity', {
      p_pool_id: poolId,
      p_farmer_id: farmerId,
      p_qty_kg: qtyKg,
      p_total_amount_paise: totalAmountPaise,
      p_advance_amount_paise: advanceAmountPaise,
      p_expires_at: expiresAt,
      p_idempotency_key: idempotencyKey,
    });

    if (error) {
      return res.status(500).json({ error: error.message });
    }
    if (!data?.ok) {
      const code = data?.error === 'INSUFFICIENT_CAPACITY' ? 409 : 400;
      return res.status(code).json(data);
    }

    return res.status(201).json({
      ...data,
      totalAmountPaise,
      advanceAmountPaise,
      advancePercentage: PAYMENT_CONFIG.advancePercentage,
      expiresAt,
    });
  })
);

// 6. Create payment order for a reservation
router.post(
  '/payments/orders',
  authenticateToken,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const farmerId = req.user?.id;
    if (!farmerId) return res.status(401).json({ error: 'Unauthorized' });

    const reservationId = String(req.body?.reservationId || '');
    const poolId = String(req.body?.poolId || '');
    const amountPaise = Number(req.body?.amountPaise);
    const idempotencyKey = String(req.body?.idempotencyKey || req.headers['idempotency-key'] || '');

    if (!reservationId || !poolId || !Number.isInteger(amountPaise) || amountPaise <= 0 || !idempotencyKey) {
      return res.status(400).json({ error: 'Invalid payment order request' });
    }

    const order = createProviderOrder({ reservationId, poolId, farmerId, amountPaise, idempotencyKey });
    if (supabaseAdmin) {
      await supabaseAdmin.from('payment_orders').insert({
        reservation_id: reservationId,
        pool_id: poolId,
        farmer_id: farmerId,
        provider: order.provider,
        provider_order_id: order.providerOrderId,
        amount_paise: order.amountPaise,
        currency: order.currency,
        status: order.status,
        idempotency_key: idempotencyKey,
      });
    }

    return res.status(201).json(order);
  })
);

// 7. Signed payment webhook (HMAC-SHA256)
router.post(
  '/payments/webhook',
  asyncHandler(async (req: Request, res: Response) => {
    const rawBody = JSON.stringify(req.body || {});
    const sig = req.headers['x-razorpay-signature'] as string | undefined;
    if (!verifyWebhookSignature(rawBody, sig)) {
      return res.status(401).json({ error: 'Invalid webhook signature' });
    }

    const eventId = String(req.body?.eventId || '');
    const providerOrderId = String(req.body?.providerOrderId || '');
    const eventType = String(req.body?.eventType || 'payment.captured');

    if (supabaseAdmin && providerOrderId) {
      const { data: order } = await supabaseAdmin
        .from('payment_orders')
        .select('id, reservation_id, pool_id, status')
        .eq('provider_order_id', providerOrderId)
        .maybeSingle();

      if (order) {
        await supabaseAdmin.from('payment_events').upsert(
          {
            payment_order_id: order.id,
            event_type: eventType,
            webhook_event_id: eventId || null,
            signature_verified: true,
            payload: req.body,
          },
          { onConflict: 'webhook_event_id', ignoreDuplicates: true }
        );

        if (eventType === 'payment.captured') {
          await supabaseAdmin.from('payment_orders').update({ status: 'CAPTURED' }).eq('id', order.id);
          await supabaseAdmin
            .from('pool_quantity_reservations')
            .update({ status: 'CONFIRMED' })
            .eq('id', order.reservation_id);
        }
      }
    }

    return res.json({ received: true, verified: true });
  })
);

// 8. RL Market Recommendation proxy with safe deterministic fallback
router.post(
  '/market-recommendations',
  authenticateToken,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const optimizerBase = process.env.OPTIMIZER_BASE_URL || 'http://127.0.0.1:8000';
    const token = process.env.OPTIMIZER_INTERNAL_TOKEN || '';
    const candidates = Array.isArray(req.body?.candidates) ? req.body.candidates : [];

    try {
      const resp = await fetch(`${optimizerBase}/recommendations/markets`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'x-internal-token': token } : {}),
        },
        body: JSON.stringify({
          farmer_id: req.user?.id || 'unknown',
          crop: req.body?.crop || 'tomato',
          quantity_kg: Number(req.body?.quantityKg ?? 500),
          inventory_age_days: Number(req.body?.inventoryAgeDays ?? 0),
          weather_risk: Number(req.body?.weatherRisk ?? 0.1),
          candidates,
        }),
        signal: AbortSignal.timeout(4000),
      });
      if (resp.ok) {
        const data = await resp.json();
        return res.json(data);
      }
    } catch {
      // Safe deterministic fallback below
    }

    const best = candidates[0] || null;
    return res.json({
      request_id: `fallback-${Date.now()}`,
      model_name: 'rule_baseline',
      model_version: '1.0.0',
      model_mode: 'RULE_BASELINE',
      dataset_type: 'DETERMINISTIC_RULE',
      fallback_used: true,
      recommended_market_id: best?.market_id ?? null,
      recommended_market_name: best?.market_name ?? null,
      reason: 'Python RL service unavailable; fell back to deterministic rule baseline.',
    });
  })
);

// 9. Notifications
router.get(
  '/notifications',
  authenticateToken,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user?.id;
    if (!userId || !supabaseAdmin) return res.json({ notifications: [] });

    const { data, error } = await supabaseAdmin
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(30);

    if (error) return res.status(500).json({ error: error.message });
    return res.json({ notifications: data || [] });
  })
);

router.patch(
  '/notifications/:id/read',
  authenticateToken,
  asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.user?.id;
    if (!userId || !supabaseAdmin) return res.status(401).json({ error: 'Unauthorized' });

    const { error } = await supabaseAdmin
      .from('notifications')
      .update({ is_read: true })
      .eq('id', req.params.id)
      .eq('user_id', userId);

    if (error) return res.status(500).json({ error: error.message });
    return res.json({ ok: true });
  })
);

export default router;
