import { describe, it, expect } from 'vitest';
import { NetProfitService } from '../src/services/netProfit.service.js';
import { MandiPriceRecord } from '../src/services/mandiPrice.service.js';

const NOW_ISO = '2026-11-29T00:00:00.000Z';
const VALID_UNTIL = '2026-12-01T00:00:00.000Z';

function makeLiveRecord(overrides: Partial<MandiPriceRecord> = {}): MandiPriceRecord {
  return {
    state: 'West Bengal',
    district: 'Purba Medinipur',
    market: 'Haldia',
    commodity: 'Potato',
    variety: 'Jyoti',
    grade: 'FAQ',
    unit: 'INR/Quintal',
    arrivalDate: '28/11/2026',
    minPrice: 1800,
    maxPrice: 2200,
    modalPrice: 2000,
    suspicious: false,
    recordSource: 'LIVE_AGMARKNET',
    isHistorical: false,
    isStale: false,
    ...overrides,
  };
}

describe('NetProfitService — Mathematical Correctness & Financial Invariants', () => {
  it('calculates gross revenue, physical loss, percentage + fixed fees, net return, and break-even price', () => {
    const res = NetProfitService.compareMarkets({
      commodity: 'Potato',
      quantityValue: 1000,
      quantityUnit: 'kg', // 10 quintals
      nowIso: NOW_ISO,
      mandiPrices: [makeLiveRecord({ modalPrice: 2000 })],
      individualQuote: { quotedAmountInr: 1500, validUntil: VALID_UNTIL, status: 'ACCEPTED' },
      lossEstimate: { lossFraction: 0.05, source: 'farmer_estimate', timestamp: NOW_ISO },
      costs: {
        loadingInr: 200,
        unloadingInr: 150,
        packagingInr: 250,
        mandiFeePercent: 2, // 2% of gross revenue
        commissionFixedInr: 100,
      },
    });

    expect(res.harvestedQuintals).toBe(10);
    const m = res.individualResults[0];
    expect(m.saleableQuintals).toBe(9.5);
    expect(m.estimatedLossQuintals).toBe(0.5);
    expect(m.grossRevenueInr).toBe(19000); // 9.5 * 2000
    expect(m.costBreakdown.mandiFeesInr).toBe(380); // 2% of 19000
    expect(m.costBreakdown.totalCostInr).toBe(2580); // 1500 + 200 + 150 + 250 + 380 + 100
    expect(m.netReturnInr).toBe(16420); // 19000 - 2580
    expect(m.netReturnPerHarvestedQuintalInr).toBe(1642);
    expect(m.breakEvenPricePerQuintalInr).toBe(236.31); // FixedCosts / (9.5 * (1 - r))
    expect(m.completenessStatus).toBe('COMPLETE');
  });

  it('allocates pooled transport costs so shares sum exactly to the accepted quote', () => {
    const alloc = NetProfitService.allocatePooledTransportCost(1000, [
      { farmerId: 'f1', quantityQuintals: 10, status: 'CONFIRMED' },
      { farmerId: 'f2', quantityQuintals: 10, status: 'CONFIRMED' },
      { farmerId: 'f3', quantityQuintals: 10, status: 'CONFIRMED' },
      { farmerId: 'f4', quantityQuintals: 50, status: 'CANCELLED' },
    ]);

    const sumPaise = alloc.allocations.reduce((acc, a) => acc + a.allocatedPaise, 0);
    expect(sumPaise).toBe(100000);
    expect(alloc.allocations).toHaveLength(3);
    expect(alloc.allocations[0].allocatedCostInr).toBe(333.34);
    expect(alloc.allocations[1].allocatedCostInr).toBe(333.33);
    expect(alloc.allocations[2].allocatedCostInr).toBe(333.33);
  });

  it('rejects negative or zero quantities', () => {
    expect(() =>
      NetProfitService.compareMarkets({
        commodity: 'Potato',
        quantityValue: 0,
        quantityUnit: 'quintal',
        mandiPrices: [],
      })
    ).toThrow();
  });
});

describe('NetProfitService — Data Integrity & Recommendation Behaviour', () => {
  it('excludes historical, stale, suspicious, and mismatched markets', () => {
    const res = NetProfitService.compareMarkets({
      commodity: 'Potato',
      variety: 'Jyoti',
      quantityValue: 10,
      quantityUnit: 'quintal',
      nowIso: NOW_ISO,
      mandiPrices: [
        makeLiveRecord({ market: 'HistoricalMandi', isHistorical: true, recordSource: 'HISTORICAL_ARCHIVE' }),
        makeLiveRecord({ market: 'StaleMandi', isStale: true }),
        makeLiveRecord({ market: 'SuspiciousMandi', suspicious: true }),
        makeLiveRecord({ market: 'WrongVarietyMandi', variety: 'Chandramukhi' }),
        makeLiveRecord({ market: 'ValidMandi', modalPrice: 2100 }),
      ],
    });

    expect(res.individualResults).toHaveLength(1);
    expect(res.individualResults[0].market).toBe('ValidMandi');
    expect(res.individualResults[0].completenessStatus).toBe('PROVISIONAL');
    expect(res.individualResults[0].missingInputs).toContain('accepted_transport_quote');
    expect(res.individualResults[0].missingInputs).toContain('post_harvest_loss_estimate');
    expect(res.excludedMarkets.length).toBe(4);
  });

  it('prefers verified open buyer order over expired/unverified orders and ranks 3+ markets by net return', () => {
    const res = NetProfitService.compareMarkets({
      farmerId: 'f1',
      commodity: 'Potato',
      quantityValue: 10,
      quantityUnit: 'quintal',
      nowIso: NOW_ISO,
      mandiPrices: [
        makeLiveRecord({ market: 'Mandi A', modalPrice: 1900 }),
        makeLiveRecord({ market: 'Mandi B', modalPrice: 2100 }),
        makeLiveRecord({ market: 'Mandi C', modalPrice: 2050 }),
      ],
      buyerOrders: [
        {
          orderId: 'ord-valid',
          mandiName: 'Haldia Buyer Hub',
          district: 'Purba Medinipur',
          state: 'West Bengal',
          commodity: 'Potato',
          requiredQuantityQuintals: 20,
          offeredPricePerQuintal: 2300,
          deliveryWindowEnd: VALID_UNTIL,
          isVerified: true,
          status: 'OPEN',
        },
        {
          orderId: 'ord-expired',
          mandiName: 'Expired Hub',
          district: 'Bankura',
          state: 'West Bengal',
          commodity: 'Potato',
          requiredQuantityQuintals: 20,
          offeredPricePerQuintal: 3000,
          deliveryWindowEnd: '2026-11-01T00:00:00.000Z',
          isVerified: true,
          status: 'OPEN',
        },
      ],
      individualQuote: { quotedAmountInr: 2000, validUntil: VALID_UNTIL, status: 'ACCEPTED' },
      pooledQuote: { quotedAmountInr: 3000, validUntil: VALID_UNTIL, status: 'ACCEPTED' },
      poolMembers: [
        { farmerId: 'f1', quantityQuintals: 10 },
        { farmerId: 'f2', quantityQuintals: 20 },
      ],
      lossEstimate: { lossFraction: 0.02, source: 'farmer', timestamp: NOW_ISO },
    });

    expect(res.individualResults.length).toBe(4);
    expect(res.recommendedMarket?.market).toBe('Haldia Buyer Hub');
    expect(res.recommendedMarket?.priceSource).toBe('VERIFIED_BUYER_ORDER');
    expect(res.poolingBenefitStatus).toBe('CALCULATED');
    expect(res.poolingBenefitInr).toBe(1000); // 2000 individual - 1000 pooled share
  });
});
