import { describe, it, expect } from 'vitest';
import { CropListingService } from '../src/services/logistics/cropListing.service';
import { PoolCompatibilityService } from '../src/services/logistics/poolCompatibility.service';

describe('Phase 2A: CropListingService & PoolCompatibilityService', () => {
  it('converts kg, quintal, and tonne to canonical kg and rejects invalid units/quantities', () => {
    expect(CropListingService.toCanonicalKg(250, 'kg')).toBe(250);
    expect(CropListingService.toCanonicalKg(5, 'quintal')).toBe(500);
    expect(CropListingService.toCanonicalKg(1.5, 'tonne')).toBe(1500);
    expect(() => CropListingService.toCanonicalKg(0, 'kg')).toThrow(/positive finite/);
    expect(() => CropListingService.toCanonicalKg(-10, 'quintal')).toThrow(/positive finite/);
    expect(() => CropListingService.toCanonicalKg(10, 'bushel' as any)).toThrow(/Unsupported quantity unit/);
  });

  it('enforces valid listing lifecycle transitions and prevents over-allocation', () => {
    expect(CropListingService.canTransition('DRAFT', 'ACTIVE')).toBe(true);
    expect(CropListingService.canTransition('ACTIVE', 'PARTIALLY_ALLOCATED')).toBe(true);
    expect(CropListingService.canTransition('SOLD', 'ACTIVE')).toBe(false);
    expect(CropListingService.canTransition('CANCELLED', 'ACTIVE')).toBe(false);

    expect(() => CropListingService.assertCanAllocate(500, 300)).not.toThrow();
    expect(() => CropListingService.assertCanAllocate(500, 501)).toThrow(/Over-allocation rejected/);
  });

  it('accepts compatible farmer listing into pool and explains inclusion reasons', () => {
    const res = PoolCompatibilityService.evaluate(
      {
        commodity: 'Tomato',
        variety: 'Hybrid',
        grade: 'A',
        remainingQuantityKg: 400,
        preferredMandi: 'Haldia APMC',
        latitude: 22.0667,
        longitude: 88.0667,
        pickupWindowStart: '2026-12-05T06:00:00Z',
        pickupWindowEnd: '2026-12-05T18:00:00Z',
      },
      {
        commodity: 'Tomato',
        variety: 'Hybrid',
        grade: 'A',
        targetMandi: 'Haldia APMC',
        availableCapacityKg: 1000,
        currentTotalKg: 500,
        latitude: 22.1,
        longitude: 88.1,
        departureWindowStart: '2026-12-05T08:00:00Z',
        departureWindowEnd: '2026-12-05T16:00:00Z',
      }
    );

    expect(res.compatible).toBe(true);
    expect(res.score).toBe(100);
    expect(res.estimatedAggregateQuantityKg).toBe(900);
    expect(res.reasonsForExclusion).toHaveLength(0);
    expect(res.distanceNote).toContain('not road-network distance');
  });

  it('rejects incompatible listing (crop, mandi, capacity, distance) with clear explanations', () => {
    const res = PoolCompatibilityService.evaluate(
      {
        commodity: 'Potato',
        remainingQuantityKg: 1200,
        preferredMandi: 'Kolkata APMC',
        latitude: 22.5726,
        longitude: 88.3639,
        pickupWindowStart: '2026-12-06T06:00:00Z',
        pickupWindowEnd: '2026-12-06T12:00:00Z',
      },
      {
        commodity: 'Tomato',
        targetMandi: 'Haldia APMC',
        availableCapacityKg: 800,
        currentTotalKg: 200,
        latitude: 22.0667,
        longitude: 88.0667,
        departureWindowStart: '2026-12-05T08:00:00Z',
        departureWindowEnd: '2026-12-05T16:00:00Z',
      },
      { maxPickupDistanceApproxKm: 50 }
    );

    expect(res.compatible).toBe(false);
    expect(res.reasonsForExclusion.length).toBeGreaterThanOrEqual(4);
  });
});
