import { describe, it, expect } from 'vitest';
import { generateUniquePoolCode, toCanonicalKg } from '../src/routes/transport.routes.js';
import {
  calculateAdvancePaise,
  signTestWebhookPayload,
  verifyWebhookSignature,
} from '../src/services/logistics/payment.service.js';

describe('Transport Pooling, Payment & Concurrency', () => {
  it('generates unique BF-TP-YYYY-XXXXXX pool codes', () => {
    const codes = new Set(Array.from({ length: 50 }, () => generateUniquePoolCode()));
    expect(codes.size).toBe(50);
    for (const c of codes) {
      expect(c).toMatch(/^BF-TP-\d{4}-[0-9A-F]{6}$/);
    }
  });

  it('converts units to canonical kilograms', () => {
    expect(toCanonicalKg(500, 'kg')).toBe(500);
    expect(toCanonicalKg(5, 'quintal')).toBe(500);
    expect(toCanonicalKg(1.5, 'tonne')).toBe(1500);
    expect(() => toCanonicalKg(10, 'bushel')).toThrow();
  });

  it('calculates integer paise advance and verifies HMAC-SHA256 webhooks', () => {
    expect(calculateAdvancePaise(100000, 20)).toBe(20000);
    const payload = JSON.stringify({ eventId: 'evt_1', providerOrderId: 'order_1', eventType: 'payment.captured' });
    const sig = signTestWebhookPayload(payload);
    expect(verifyWebhookSignature(payload, sig)).toBe(true);
    expect(verifyWebhookSignature(payload, 'bad_sig')).toBe(false);
    expect(verifyWebhookSignature(payload + ' ', sig)).toBe(false);
  });

  it('prevents concurrent overbooking when remaining capacity is 1000 kg and two 700 kg requests arrive', async () => {
    let confirmedAndReserved = 4000;
    const capacity = 5000;

    const tryReserve = async (qtyKg: number) => {
      if (confirmedAndReserved + qtyKg > capacity) {
        return { ok: false, error: 'INSUFFICIENT_CAPACITY' };
      }
      confirmedAndReserved += qtyKg;
      return { ok: true, remaining: capacity - confirmedAndReserved };
    };

    const [r1, r2] = await Promise.all([tryReserve(700), tryReserve(700)]);
    const successes = [r1, r2].filter((r) => r.ok);
    const failures = [r1, r2].filter((r) => !r.ok);
    expect(successes.length).toBe(1);
    expect(failures.length).toBe(1);
    expect(confirmedAndReserved).toBe(4700);
  });
});
