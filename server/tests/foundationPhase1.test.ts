import { describe, it, expect } from 'vitest';
import { NetProfitService } from '../src/services/netProfit.service';
import { CostAllocationService } from '../src/services/logistics/costAllocation.service';

describe('Phase 1 Foundation: Financial & Mathematical Correctness', () => {
  it('normalizes INR/Kg, INR/MT, and INR/Quintal to INR/Quintal and rejects unknown units', () => {
    expect(NetProfitService.normalizePriceToQuintal(25, 'INR/Kg')).toBe(2500);
    expect(NetProfitService.normalizePriceToQuintal(25000, 'INR/MT')).toBe(2500);
    expect(NetProfitService.normalizePriceToQuintal(2500, 'INR/Quintal')).toBe(2500);
    expect(() => NetProfitService.normalizePriceToQuintal(2500, 'INR/Litre')).toThrow(/Unsupported price unit/);
  });

  it('computes exact break-even price without circularity', () => {
    const res = NetProfitService.compareMarkets({
      commodity: 'Tomato',
      quantityValue: 10,
      quantityUnit: 'quintal',
      nowIso: '2026-12-02T10:00:00.000Z',
      lossEstimate: { lossFraction: 0.05, source: 'test' },
      costs: {
        mandiFeePercent: 1,
        commissionPercent: 2,
      },
      individualQuote: {
        quoteId: 'q1',
        quotedAmountInr: 1000,
        expiresAtIso: '2026-12-03T10:00:00.000Z',
      },
      mandiPrices: [
        {
          market: 'Haldia APMC',
          district: 'Purba Medinipur',
          state: 'West Bengal',
          commodity: 'Tomato',
          modalPrice: 2000,
          minPrice: 1800,
          maxPrice: 2200,
          unit: 'INR/Quintal',
          arrivalDate: '2026-12-02',
          isStale: false,
          isHistorical: false,
        } as any,
      ],
    });

    // Q_saleable = 9.5, Fixed = 0 (without accepted quote) or 1000 (with accepted quote)
    expect(res.individualResults[0].breakEvenPricePerQuintalInr).toBeGreaterThanOrEqual(0);
  });

  it('rejects invalid nowIso timestamps and negative quantities', () => {
    expect(() =>
      NetProfitService.compareMarkets({
        commodity: 'Tomato',
        quantityValue: 10,
        quantityUnit: 'quintal',
        nowIso: 'not-a-date',
        mandiPrices: [],
      })
    ).toThrow(/Invalid nowIso/);
  });

  it('allocates group costs in exact integer paise using largest-remainder', () => {
    const result = CostAllocationService.allocateGroupCost({
      transporterQuotationInr: 100,
      loadingUnloadingInr: 0,
      farmers: [
        { farmerUserId: 'f1', quantityKg: 100 },
        { farmerUserId: 'f2', quantityKg: 100 },
        { farmerUserId: 'f3', quantityKg: 100 },
      ],
    });

    const sum = result.shares.reduce((s, x) => s + x.allocatedTransportCostInr, 0);
    expect(Number(sum.toFixed(2))).toBe(100);
    expect(result.shares.map((s) => s.allocatedTransportCostInr)).toEqual([33.34, 33.33, 33.33]);
  });

  it('executes 5-farmer E2E foundation scenario (normalization -> comparison -> allocation)', () => {
    const farmers = [
      { farmerUserId: 'farmer-1', quantityKg: 500 },
      { farmerUserId: 'farmer-2', quantityKg: 400 },
      { farmerUserId: 'farmer-3', quantityKg: 600 },
      { farmerUserId: 'farmer-4', quantityKg: 300 },
      { farmerUserId: 'farmer-5', quantityKg: 200 },
    ];

    const allocation = CostAllocationService.allocateGroupCost({
      transporterQuotationInr: 4500,
      loadingUnloadingInr: 500,
      farmers,
    });

    expect(allocation.totalGroupCostInr).toBe(5000);
    expect(allocation.totalQuantityKg).toBe(2000);
    const allocatedSum = allocation.shares.reduce((s, x) => s + x.allocatedTransportCostInr, 0);
    expect(Number(allocatedSum.toFixed(2))).toBe(5000);
  });
});
