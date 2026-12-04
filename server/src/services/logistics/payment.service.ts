import crypto from 'crypto';

export interface PaymentOrderInput {
  reservationId: string;
  poolId: string;
  farmerId: string;
  amountPaise: number;
  idempotencyKey: string;
}

export interface PaymentOrderResult {
  provider: string;
  providerOrderId: string;
  amountPaise: number;
  currency: 'INR';
  status: 'CREATED';
}

export const PAYMENT_CONFIG = {
  advancePercentage: Number(process.env.ADVANCE_PAYMENT_PCT ?? 20),
  reservationExpiryMinutes: Number(process.env.RESERVATION_EXPIRY_MINUTES ?? 15),
  webhookSecret: process.env.PAYMENT_WEBHOOK_SECRET || 'bharatfarm_test_webhook_secret',
  provider: process.env.RAZORPAY_KEY_ID ? 'razorpay' : 'razorpay_test',
};

export function calculateAdvancePaise(totalAmountPaise: number, pct = PAYMENT_CONFIG.advancePercentage): number {
  if (totalAmountPaise <= 0) return 0;
  return Math.max(100, Math.round((totalAmountPaise * pct) / 100));
}

export function createProviderOrder(input: PaymentOrderInput): PaymentOrderResult {
  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) {
    throw new Error('amountPaise must be a positive integer');
  }
  const suffix = crypto.randomBytes(6).toString('hex');
  return {
    provider: PAYMENT_CONFIG.provider,
    providerOrderId: `order_${PAYMENT_CONFIG.provider}_${suffix}`,
    amountPaise: input.amountPaise,
    currency: 'INR',
    status: 'CREATED',
  };
}

export function signTestWebhookPayload(rawBody: string, secret = PAYMENT_CONFIG.webhookSecret): string {
  return crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
}

export function verifyWebhookSignature(
  rawBody: string,
  signature: string | undefined,
  secret = PAYMENT_CONFIG.webhookSecret
): boolean {
  if (!signature) return false;
  const expected = signTestWebhookPayload(rawBody, secret);
  const sigBuf = Buffer.from(signature, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}
