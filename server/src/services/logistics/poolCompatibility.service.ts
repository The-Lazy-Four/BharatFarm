export interface CompatibilityListingInput {
  commodity: string;
  variety?: string;
  grade?: string;
  remainingQuantityKg: number;
  preferredMandi?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  pickupWindowStart: string;
  pickupWindowEnd: string;
}

export interface CompatibilityPoolInput {
  commodity: string;
  variety?: string;
  grade?: string;
  targetMandi: string;
  availableCapacityKg: number;
  currentTotalKg: number;
  latitude?: number | null;
  longitude?: number | null;
  departureWindowStart: string;
  departureWindowEnd: string;
}

export interface CompatibilityThresholds {
  maxPickupDistanceApproxKm?: number;
  requireVarietyMatch?: boolean;
  requireGradeMatch?: boolean;
}

export interface CompatibilityResult {
  compatible: boolean;
  score: number;
  reasonsForInclusion: string[];
  reasonsForExclusion: string[];
  estimatedAggregateQuantityKg: number;
  distanceApproxKm: number | null;
  distanceNote: string;
}

function haversineApproxKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(2));
}

export class PoolCompatibilityService {
  static evaluate(
    listing: CompatibilityListingInput,
    pool: CompatibilityPoolInput,
    thresholds: CompatibilityThresholds = {}
  ): CompatibilityResult {
    const maxDistKm = thresholds.maxPickupDistanceApproxKm ?? 75;
    const requireVariety = thresholds.requireVarietyMatch ?? false;
    const requireGrade = thresholds.requireGradeMatch ?? false;

    const reasonsForInclusion: string[] = [];
    const reasonsForExclusion: string[] = [];
    let score = 0;

    // 1. Crop match (mandatory)
    if (listing.commodity.trim().toLowerCase() === pool.commodity.trim().toLowerCase()) {
      score += 30;
      reasonsForInclusion.push(`Crop matches (${pool.commodity}).`);
    } else {
      reasonsForExclusion.push(`Crop mismatch: listing is ${listing.commodity}, pool is ${pool.commodity}.`);
    }

    // 2. Variety match
    if (listing.variety && pool.variety) {
      if (listing.variety.trim().toLowerCase() === pool.variety.trim().toLowerCase()) {
        score += 10;
        reasonsForInclusion.push(`Variety matches (${pool.variety}).`);
      } else if (requireVariety) {
        reasonsForExclusion.push(`Variety mismatch: ${listing.variety} vs ${pool.variety}.`);
      }
    }

    // 3. Grade match
    if (listing.grade && pool.grade) {
      if (listing.grade.trim().toLowerCase() === pool.grade.trim().toLowerCase()) {
        score += 10;
        reasonsForInclusion.push(`Quality grade matches (${pool.grade}).`);
      } else if (requireGrade) {
        reasonsForExclusion.push(`Grade mismatch: ${listing.grade} vs ${pool.grade}.`);
      }
    }

    // 4. Target mandi match
    if (listing.preferredMandi) {
      if (listing.preferredMandi.trim().toLowerCase() === pool.targetMandi.trim().toLowerCase()) {
        score += 20;
        reasonsForInclusion.push(`Target mandi matches (${pool.targetMandi}).`);
      } else {
        reasonsForExclusion.push(
          `Target mandi mismatch: listing prefers ${listing.preferredMandi}, pool targets ${pool.targetMandi}.`
        );
      }
    } else {
      score += 10;
      reasonsForInclusion.push(`Listing has no conflicting mandi preference (pool targets ${pool.targetMandi}).`);
    }

    // 5. Pickup proximity (geographic approximation, distinct from road distance)
    let distanceApproxKm: number | null = null;
    if (
      listing.latitude != null &&
      listing.longitude != null &&
      pool.latitude != null &&
      pool.longitude != null
    ) {
      distanceApproxKm = haversineApproxKm(listing.latitude, listing.longitude, pool.latitude, pool.longitude);
      if (distanceApproxKm <= maxDistKm) {
        score += 15;
        reasonsForInclusion.push(`Pickup within ${distanceApproxKm} km (approx. straight-line <= ${maxDistKm} km).`);
      } else {
        reasonsForExclusion.push(
          `Pickup distance ~${distanceApproxKm} km exceeds threshold of ${maxDistKm} km.`
        );
      }
    }

    // 6. Availability window overlap
    const lStart = Date.parse(listing.pickupWindowStart);
    const lEnd = Date.parse(listing.pickupWindowEnd);
    const pStart = Date.parse(pool.departureWindowStart);
    const pEnd = Date.parse(pool.departureWindowEnd);
    if (Number.isFinite(lStart) && Number.isFinite(lEnd) && Number.isFinite(pStart) && Number.isFinite(pEnd)) {
      if (lStart <= pEnd && lEnd >= pStart) {
        score += 15;
        reasonsForInclusion.push('Pickup availability overlaps with pool departure window.');
      } else {
        reasonsForExclusion.push('Pickup availability window does not overlap pool departure window.');
      }
    }

    // 7. Quantity & vehicle capacity feasibility
    if (listing.remainingQuantityKg <= 0) {
      reasonsForExclusion.push('Listing has zero remaining available quantity.');
    } else if (listing.remainingQuantityKg > pool.availableCapacityKg) {
      reasonsForExclusion.push(
        `Listing quantity (${listing.remainingQuantityKg} kg) exceeds pool available capacity (${pool.availableCapacityKg} kg).`
      );
    } else {
      reasonsForInclusion.push(
        `Quantity (${listing.remainingQuantityKg} kg) fits within pool capacity (${pool.availableCapacityKg} kg).`
      );
    }

    return {
      compatible: reasonsForExclusion.length === 0,
      score: Math.min(100, score),
      reasonsForInclusion,
      reasonsForExclusion,
      estimatedAggregateQuantityKg: Number((pool.currentTotalKg + listing.remainingQuantityKg).toFixed(2)),
      distanceApproxKm,
      distanceNote: 'Geographic Haversine approximation (not road-network distance).',
    };
  }
}
