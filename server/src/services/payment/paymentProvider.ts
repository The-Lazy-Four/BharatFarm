import crypto from 'node:crypto';

export interface PaymentOrder {
  orderId: string;
  bookingId: string;
  amountPaise: number;
  mode: 'TEST_MODE';
}

export interface VerifiedWebhookEvent {
  providerEventId: string;
  bookingId: string;
  eventType: 'ADVANCE_PAID';
}

export interface PaymentProvider {
  createOrder(bookingId: string, amountPaise: number): Promise<PaymentOrder>;
  verifyWebhook(rawBody: string, signature: string): VerifiedWebhookEvent;
}

export class TestModePaymentProvider implements PaymentProvider {
  private readonly secret: string;

  constructor(secret = process.env.TEST_PAYMENT_WEBHOOK_SECRET || 'bharatfarm-test-mode-secret') {
    this.secret = secret;
  }

  async createOrder(bookingId: string, amountPaise: number): Promise<PaymentOrder> {
    return {
      orderId: `test_ord_${bookingId.slice(0, 8)}_${Date.now()}`,
      bookingId,
      amountPaise,
      mode: 'TEST_MODE',
    };
  }

  signTestPayload(rawBody: string): string {
    return crypto.createHmac('sha256', this.secret).update(rawBody).digest('hex');
  }

  verifyWebhook(rawBody: string, signature: string): VerifiedWebhookEvent {
    const expected = this.signTestPayload(rawBody);
    const sigBuf = Buffer.from(signature || '', 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      throw new Error('Invalid payment webhook signature');
    }
    const parsed = JSON.parse(rawBody);
    if (!parsed.providerEventId || !parsed.bookingId) {
      throw new Error('Missing providerEventId or bookingId in webhook payload');
    }
    return {
      providerEventId: String(parsed.providerEventId),
      bookingId: String(parsed.bookingId),
      eventType: 'ADVANCE_PAID',
    };
  }
}
