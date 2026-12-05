import { describe, expect, it } from 'vitest';
import { TestModePaymentProvider } from '../src/services/payment/paymentProvider.js';

describe('TestModePaymentProvider', () => {
  const provider = new TestModePaymentProvider('unit-test-secret');

  it('creates a TEST_MODE order with exact paise amount', async () => {
    const order = await provider.createOrder('booking-123', 25000);
    expect(order.mode).toBe('TEST_MODE');
    expect(order.bookingId).toBe('booking-123');
    expect(order.amountPaise).toBe(25000);
  });

  it('verifies a valid HMAC-signed webhook payload', () => {
    const body = JSON.stringify({ providerEventId: 'evt_1', bookingId: 'booking-123' });
    const sig = provider.signTestPayload(body);
    const event = provider.verifyWebhook(body, sig);
    expect(event.providerEventId).toBe('evt_1');
    expect(event.bookingId).toBe('booking-123');
    expect(event.eventType).toBe('ADVANCE_PAID');
  });

  it('rejects an invalid webhook signature', () => {
    const body = JSON.stringify({ providerEventId: 'evt_1', bookingId: 'booking-123' });
    expect(() => provider.verifyWebhook(body, 'bad-signature')).toThrow('Invalid payment webhook signature');
  });

  it('rejects a payload missing providerEventId or bookingId', () => {
    const body = JSON.stringify({ providerEventId: 'evt_1' });
    const sig = provider.signTestPayload(body);
    expect(() => provider.verifyWebhook(body, sig)).toThrow('Missing providerEventId or bookingId');
  });
});
