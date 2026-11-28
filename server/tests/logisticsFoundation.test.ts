import { describe, it, expect, vi, afterEach } from 'vitest';
import { MarketSelectionService } from '../src/services/logistics/marketSelection.service.js';
import { FarmerGroupingService } from '../src/services/logistics/farmerGrouping.service.js';
import { TransporterService } from '../src/services/logistics/transporter.service.js';
import { RoadRoutingService } from '../src/services/logistics/roadRouting.service.js';
import { CostAllocationService } from '../src/services/logistics/costAllocation.service.js';
import { BookingLifecycleService } from '../src/services/logistics/bookingLifecycle.service.js';

describe('BharatFarm Step 1 Foundation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1-3. Market Selection: computes net return, flags missing expenses & stale prices, never picks highest modal price blindly', () => {
    const now = new Date('2026-11-29T10:00:00Z');
    const result = MarketSelectionService.evaluateMarkets(
      {
        commodity: 'Potato',
        variety: 'Jyoti',
        quantityKg: 1000,
        farmgateOfferPerKg: 18,
        now
      },
      [
        {
          mandiId: 'mandi_high_modal_high_cost',
          marketName: 'Far Mandi',
          district: 'Howrah',
          state: 'West Bengal',
          latitude: 22.59,
          longitude: 88.26,
          priceRecord: {
            state: 'West Bengal',
            district: 'Howrah',
            market: 'Far Mandi',
            commodity: 'Potato',
            variety: 'Jyoti',
            grade: 'FAQ',
            arrivalDate: '2026-11-28',
            minPrice: 2200,
            maxPrice: 2600,
            modalPrice: 2500, // ₹25/kg
            suspicious: false
          },
          roadDistanceKm: 120,
          estimatedTravelTimeMin: 180,
          estimatedTransportCostInr: 4500,
          loadingUnloadingCostInr: 800,
          marketFeesInr: 500,
          packagingCostInr: 600,
          expectedSpoilagePercent: 5
        },
        {
          mandiId: 'mandi_better_net',
          marketName: 'Near Mandi',
          district: 'Purba Medinipur',
          state: 'West Bengal',
          latitude: 22.1,
          longitude: 88.05,
          priceRecord: {
            state: 'West Bengal',
            district: 'Purba Medinipur',
            market: 'Near Mandi',
            commodity: 'Potato',
            variety: 'Jyoti',
            grade: 'FAQ',
            arrivalDate: '2026-11-28',
            minPrice: 2100,
            maxPrice: 2400,
            modalPrice: 2300, // ₹23/kg
            suspicious: false
          },
          roadDistanceKm: 18,
          estimatedTravelTimeMin: 35,
          estimatedTransportCostInr: 900,
          loadingUnloadingCostInr: 400,
          marketFeesInr: 300,
          packagingCostInr: 400,
          expectedSpoilagePercent: 1
        },
        {
          mandiId: 'mandi_incomplete_stale',
          marketName: 'Incomplete Mandi',
          district: 'Hooghly',
          state: 'West Bengal',
          latitude: 22.9,
          longitude: 88.39,
          priceRecord: {
            state: 'West Bengal',
            district: 'Hooghly',
            market: 'Incomplete Mandi',
            commodity: 'Potato',
            variety: 'Jyoti',
            grade: 'FAQ',
            arrivalDate: '2026-11-10', // stale (>3 days)
            minPrice: 2000,
            maxPrice: 2200,
            modalPrice: 2100,
            suspicious: false
          },
          roadDistanceKm: 60
          // missing transport, loading, fees, packaging, spoilage
        }
      ]
    );

    expect(result.recommendationStatus).toBe('RECOMMENDED');
    expect(result.recommendedMarket?.mandiId).toBe('mandi_better_net');
    expect(result.recommendedMarket?.beatsFarmgateOffer).toBe(true);

    const incomplete = result.alternatives.find((a) => a.mandiId === 'mandi_incomplete_stale');
    expect(incomplete?.incomplete).toBe(true);
    expect(incomplete?.priceStale).toBe(true);
    expect(incomplete?.missingFields).toContain('estimatedTransportCostInr');
  });

  it('4-7. Farmer Grouping: checks compatibility, forms bulk groups, enforces capacity & confirmed-only count', () => {
    const listings = [
      {
        listingId: 'l1',
        farmerUserId: 'f1',
        commodity: 'Potato',
        variety: 'Jyoti',
        grade: 'FAQ',
        quantityKg: 800,
        harvestReadiness: 'READY' as const,
        latitude: 22.06,
        longitude: 88.06,
        destinationMandiId: 'm1',
        pickupWindowStart: '2026-11-30T06:00:00Z',
        pickupWindowEnd: '2026-11-30T10:00:00Z'
      },
      {
        listingId: 'l2',
        farmerUserId: 'f2',
        commodity: 'Potato',
        variety: 'Jyoti',
        grade: 'FAQ',
        quantityKg: 1200,
        harvestReadiness: 'READY' as const,
        latitude: 22.07,
        longitude: 88.07,
        destinationMandiId: 'm1',
        pickupWindowStart: '2026-11-30T07:00:00Z',
        pickupWindowEnd: '2026-11-30T11:00:00Z'
      },
      {
        listingId: 'l3',
        farmerUserId: 'f3',
        commodity: 'Potato',
        variety: 'Jyoti',
        grade: 'FAQ',
        quantityKg: 1000,
        harvestReadiness: 'READY' as const,
        latitude: 22.08,
        longitude: 88.08,
        destinationMandiId: 'm1',
        pickupWindowStart: '2026-11-30T08:00:00Z',
        pickupWindowEnd: '2026-11-30T12:00:00Z'
      }
    ];

    const groups = FarmerGroupingService.formBulkGroups(listings, {
      maxPickupRadiusKm: 15,
      maxVehicleCapacityKg: 3500,
      minViableQuantityKg: 2000
    });

    expect(groups).toHaveLength(1);
    expect(groups[0].totalQuantityKg).toBe(3000);
    expect(groups[0].meetsMinimumViable).toBe(true);

    const confirmedQty = FarmerGroupingService.computeConfirmedQuantityKg([
      { farmerUserId: 'f1', quantityKg: 800, membershipStatus: 'CONFIRMED' },
      { farmerUserId: 'f2', quantityKg: 1200, membershipStatus: 'PENDING' },
      { farmerUserId: 'f3', quantityKg: 1000, membershipStatus: 'CONFIRMED' }
    ]);
    expect(confirmedQty).toBe(1800);

    expect(FarmerGroupingService.validateVehicleCapacity(3600, 3500).valid).toBe(false);
    expect(FarmerGroupingService.validateVehicleCapacity(3000, 3500).valid).toBe(true);
  });

  it('8. Transporter System: distinguishes verified vs unverified and ranks valid quotations', () => {
    const verifiedCheck = TransporterService.isProviderAndVehicleVerified(
      { providerId: 'p1', businessName: 'Bengal Agri Logistics', verificationStatus: 'VERIFIED' },
      {
        vehicleId: 'v1',
        providerId: 'p1',
        vehicleType: 'Tata Ace',
        registrationNumber: 'WB-30-AB-1234',
        capacityKg: 3500,
        verificationStatus: 'VERIFIED',
        activeStatus: true
      }
    );
    expect(verifiedCheck.eligible).toBe(true);

    const unverifiedCheck = TransporterService.isProviderAndVehicleVerified(
      { providerId: 'p2', businessName: 'Unverified Carrier', verificationStatus: 'PENDING' },
      {
        vehicleId: 'v2',
        providerId: 'p2',
        vehicleType: 'Pickup',
        registrationNumber: 'WB-30-CD-9999',
        capacityKg: 2000,
        verificationStatus: 'PENDING',
        activeStatus: true
      }
    );
    expect(unverifiedCheck.eligible).toBe(false);
  });

  it('9-11. Road Routing: fetches OSRM matrix, optimizes multi-stop route, and rejects infeasible capacity', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        code: 'Ok',
        distances: [
          [0, 12000, 5000, 25000],
          [12000, 0, 6000, 15000],
          [5000, 6000, 0, 18000],
          [25000, 15000, 18000, 0]
        ],
        durations: [
          [0, 900, 420, 1800],
          [900, 0, 480, 1200],
          [420, 480, 0, 1400],
          [1800, 1200, 1400, 0]
        ]
      })
    } as Response);

    const stops = [
      { id: 'A', label: 'Farm A', latitude: 22.06, longitude: 88.06, quantityKg: 800 },
      { id: 'B', label: 'Farm B', latitude: 22.08, longitude: 88.08, quantityKg: 1200 },
      { id: 'C', label: 'Farm C', latitude: 22.07, longitude: 88.07, quantityKg: 1000 }
    ];
    const dest = { id: 'M1', label: 'Haldia Mandi', latitude: 22.12, longitude: 88.12 };

    const matrix = await RoadRoutingService.fetchRoadMatrix([...stops, dest]);
    const optimized = RoadRoutingService.optimizeMultiStopRoute({
      pickupStops: stops,
      destination: dest,
      vehicleCapacityKg: 3500,
      objective: 'distance',
      matrix
    });

    expect(optimized.status).toBe('OPTIMIZED');
    expect(optimized.orderedStops.map((s) => s.id)).toEqual(['A', 'C', 'B']);
    expect(optimized.totalDistanceKm).toBe(26);

    const infeasible = RoadRoutingService.optimizeMultiStopRoute({
      pickupStops: stops,
      destination: dest,
      vehicleCapacityKg: 2500, // less than 3000kg total
      objective: 'distance',
      matrix
    });
    expect(infeasible.status).toBe('INFEASIBLE');
  });

  it('12. Cost Allocation: transparently allocates group transport cost with exact sum', () => {
    const allocation = CostAllocationService.allocateGroupCost({
      transporterQuotationInr: 2400,
      loadingUnloadingInr: 600,
      farmers: [
        { farmerUserId: 'f1', quantityKg: 800, expectedRevenueInr: 18400 },
        { farmerUserId: 'f2', quantityKg: 1200, expectedRevenueInr: 27600 },
        { farmerUserId: 'f3', quantityKg: 1000, expectedRevenueInr: 23000 }
      ]
    });

    expect(allocation.totalGroupCostInr).toBe(3000);
    const sum = allocation.shares.reduce((s, r) => s + r.allocatedTransportCostInr, 0);
    expect(Number(sum.toFixed(2))).toBe(3000);
    expect(allocation.shares[0].allocatedTransportCostInr).toBe(800);
    expect(allocation.shares[1].allocatedTransportCostInr).toBe(1200);
    expect(allocation.shares[2].allocatedTransportCostInr).toBe(1000);
  });

  it('13-15. Booking Lifecycle, Outcome Tracking & RL-Ready Decision Logging', () => {
    expect(() =>
      BookingLifecycleService.assertTransition('ROUTE_GENERATED', 'COMPLETED')
    ).toThrow();
    expect(() =>
      BookingLifecycleService.assertTransition('BOOKING_CONFIRMED', 'ROUTE_GENERATED')
    ).not.toThrow();

    const outcome = BookingLifecycleService.computeActualSaleOutcome({
      estimatedQuantityKg: 1000,
      actualQuantitySoldKg: 980,
      estimatedSellingPricePerKg: 23,
      actualSellingPricePerKg: 24,
      estimatedTransportCostInr: 1000,
      actualTransportCostInr: 1050,
      loadingUnloadingInr: 400,
      marketFeesInr: 300,
      packagingCostInr: 400,
      estimatedNetReturnInr: 20900
    });

    expect(outcome.grossRevenueInr).toBe(23520);
    expect(outcome.actualNetReturnInr).toBe(21370);
    expect(outcome.netReturnVarianceInr).toBe(470);

    const log = BookingLifecycleService.createDecisionLog({
      decisionType: 'MARKET_SELECTION',
      decisionContext: { commodity: 'Potato', quantityKg: 1000 },
      availableActions: [{ mandiId: 'm1' }, { mandiId: 'm2' }],
      selectedAction: { mandiId: 'm1' },
      recommendationReason: 'Highest estimated net return',
      constraints: { maxDistanceKm: 100 },
      estimatedOutcome: { expectedNetReturnInr: 20900 }
    });
    expect(log.decisionType).toBe('MARKET_SELECTION');
    expect(log.decisionTimestamp).toBeTruthy();
  });
});
