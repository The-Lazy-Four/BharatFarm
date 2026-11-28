import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from 'vitest';
import express from 'express';
import http from 'http';

const mockInsert = vi.fn();
const mockSingle = vi.fn();

vi.mock('../src/middleware/auth.middleware.js', () => ({
  authenticateToken: (req: any, _res: any, next: any) => {
    req.user = { id: 'user-123' };
    next();
  },
}));

vi.mock('../src/config/supabase.js', () => ({
  getSupabaseAdminClient: () => ({
    from: (table: string) => {
      if (table === 'sale_records') {
        return {
          insert: (payload: any) => {
            mockInsert(payload);
            return { select: () => ({ single: mockSingle }) };
          },
        };
      }
      return { insert: vi.fn().mockResolvedValue({ data: null, error: null }) };
    },
  }),
}));

vi.mock('../src/services/bookingLifecycle.service.js', () => ({
  BookingLifecycleService: {
    computeActualSaleOutcome: () => ({
      estimatedNetReturnInr: 1000,
      actualNetReturnInr: 1200,
      varianceInr: 200,
    }),
  },
}));

import salesRouter from '../src/routes/sales.routes.js';

const app = express();
app.use(express.json());
app.use((req: any, _res, next) => {
  req.user = { id: 'user-123' };
  next();
});
app.use('/api/sales', salesRouter);

let server: http.Server;
let baseUrl = '';

async function postSale(body: Record<string, unknown>) {
  const res = await fetch(`${baseUrl}/api/sales`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}

describe('POST /api/sales actualPricePerKg validation', () => {
  beforeAll(async () => {
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    mockInsert.mockClear();
    mockSingle.mockResolvedValue({
      data: { id: 'sale-1', actual_price_per_kg: 25, estimated_price_per_kg: 22 },
      error: null,
    });
  });

  it('rejects missing actualPricePerKg with 400', async () => {
    const res = await postSale({
      mandiName: 'Azadpur',
      commodity: 'Wheat',
      actualQuantityKg: 100,
      actualTransportCostInr: 200,
    });
    expect(res.status).toBe(400);
  });

  it('rejects invalid string / NaN / empty string with 400', async () => {
    for (const bad of ['abc', 'NaN', '', 'Infinity']) {
      const res = await postSale({
        mandiName: 'Azadpur',
        commodity: 'Wheat',
        actualQuantityKg: 100,
        actualPricePerKg: bad,
        actualTransportCostInr: 200,
      });
      expect(res.status).toBe(400);
    }
  });

  it('rejects zero or negative actualPricePerKg with 400', async () => {
    for (const bad of [0, -5, -0.01]) {
      const res = await postSale({
        mandiName: 'Azadpur',
        commodity: 'Wheat',
        actualQuantityKg: 100,
        actualPricePerKg: bad,
        actualTransportCostInr: 200,
      });
      expect(res.status).toBe(400);
    }
  });

  it('saves valid actualPricePerKg and keeps estimatedPricePerKg separate (201)', async () => {
    const res = await postSale({
      mandiName: 'Azadpur',
      commodity: 'Wheat',
      actualQuantityKg: 100,
      actualPricePerKg: 25,
      estimatedPricePerKg: 22,
      actualTransportCostInr: 200,
      estimatedTransportCostInr: 250,
    });
    expect(res.status).toBe(201);
    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        actual_price_per_kg: 25,
        estimated_price_per_kg: 22,
      })
    );
  });
});
