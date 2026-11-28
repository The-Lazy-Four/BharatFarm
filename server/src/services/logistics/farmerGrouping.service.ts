export interface FarmerListingForGrouping {
  listingId: string;
  farmerUserId: string;
  commodity: string;
  variety: string;
  grade: string;
  quantityKg: number;
  harvestReadiness: 'READY' | 'HARVESTING_SOON' | 'HARVESTED' | 'SOLD' | 'EXPIRED';
  latitude: number;
  longitude: number;
  destinationMandiId: string;
  pickupWindowStart: string;
  pickupWindowEnd: string;
}

export interface GroupingConstraints {
  maxPickupRadiusKm: number;
  maxVehicleCapacityKg: number;
  minViableQuantityKg?: number;
  requireSameVariety?: boolean;
  requireSameGrade?: boolean;
}

export interface CompatibilityResult {
  compatible: boolean;
  reasons: string[];
  distanceKm: number;
}

export interface BulkGroupCandidate {
  groupId: string;
  destinationMandiId: string;
  commodity: string;
  members: FarmerListingForGrouping[];
  totalQuantityKg: number;
  remainingCapacityKg: number;
  pickupWindowStart: string;
  pickupWindowEnd: string;
  meetsMinimumViable: boolean;
}

export interface PoolMemberStatusRecord {
  farmerUserId: string;
  quantityKg: number;
  membershipStatus: 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'LEFT';
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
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

export class FarmerGroupingService {
  static checkCompatibility(
    a: FarmerListingForGrouping,
    b: FarmerListingForGrouping,
    constraints: GroupingConstraints
  ): CompatibilityResult {
    const reasons: string[] = [];
    const distanceKm = haversineKm(a.latitude, a.longitude, b.latitude, b.longitude);

    if (distanceKm > constraints.maxPickupRadiusKm) {
      reasons.push(`Pickup locations are ${distanceKm} km apart (max ${constraints.maxPickupRadiusKm} km).`);
    }
    if (a.commodity.toLowerCase() !== b.commodity.toLowerCase()) {
      reasons.push(`Incompatible commodities: ${a.commodity} vs ${b.commodity}.`);
    }
    if (constraints.requireSameVariety && a.variety.toLowerCase() !== b.variety.toLowerCase()) {
      reasons.push(`Incompatible varieties: ${a.variety} vs ${b.variety}.`);
    }
    if (constraints.requireSameGrade && a.grade.toLowerCase() !== b.grade.toLowerCase()) {
      reasons.push(`Incompatible grades: ${a.grade} vs ${b.grade}.`);
    }
    if (a.destinationMandiId !== b.destinationMandiId) {
      reasons.push('Different delivery destinations.');
    }
    if (!['READY', 'HARVESTED'].includes(a.harvestReadiness) || !['READY', 'HARVESTED'].includes(b.harvestReadiness)) {
      reasons.push('Both listings must be READY or HARVESTED.');
    }

    const startMax = Math.max(new Date(a.pickupWindowStart).getTime(), new Date(b.pickupWindowStart).getTime());
    const endMin = Math.min(new Date(a.pickupWindowEnd).getTime(), new Date(b.pickupWindowEnd).getTime());
    if (startMax >= endMin) {
      reasons.push('Pickup time windows do not overlap.');
    }

    if (a.quantityKg + b.quantityKg > constraints.maxVehicleCapacityKg) {
      reasons.push(
        `Combined quantity (${a.quantityKg + b.quantityKg} kg) exceeds vehicle capacity (${constraints.maxVehicleCapacityKg} kg).`
      );
    }

    return {
      compatible: reasons.length === 0,
      reasons,
      distanceKm
    };
  }

  static formBulkGroups(
    listings: FarmerListingForGrouping[],
    constraints: GroupingConstraints
  ): BulkGroupCandidate[] {
    const eligible = listings.filter((l) => ['READY', 'HARVESTED'].includes(l.harvestReadiness) && l.quantityKg > 0);
    const groups: BulkGroupCandidate[] = [];

    for (const listing of eligible) {
      if (listing.quantityKg > constraints.maxVehicleCapacityKg) {
        continue; // Single listing exceeds max vehicle capacity
      }

      let placed = false;
      for (const group of groups) {
        const anchor = group.members[0];
        const compat = this.checkCompatibility(anchor, listing, constraints);
        const newTotal = group.totalQuantityKg + listing.quantityKg;
        const overlapStart = Math.max(
          new Date(group.pickupWindowStart).getTime(),
          new Date(listing.pickupWindowStart).getTime()
        );
        const overlapEnd = Math.min(
          new Date(group.pickupWindowEnd).getTime(),
          new Date(listing.pickupWindowEnd).getTime()
        );

        if (compat.compatible && newTotal <= constraints.maxVehicleCapacityKg && overlapStart < overlapEnd) {
          group.members.push(listing);
          group.totalQuantityKg = Number(newTotal.toFixed(2));
          group.remainingCapacityKg = Number((constraints.maxVehicleCapacityKg - group.totalQuantityKg).toFixed(2));
          group.pickupWindowStart = new Date(overlapStart).toISOString();
          group.pickupWindowEnd = new Date(overlapEnd).toISOString();
          group.meetsMinimumViable =
            constraints.minViableQuantityKg !== undefined
              ? group.totalQuantityKg >= constraints.minViableQuantityKg
              : true;
          placed = true;
          break;
        }
      }

      if (!placed) {
        const total = Number(listing.quantityKg.toFixed(2));
        groups.push({
          groupId: `grp_${groups.length + 1}`,
          destinationMandiId: listing.destinationMandiId,
          commodity: listing.commodity,
          members: [listing],
          totalQuantityKg: total,
          remainingCapacityKg: Number((constraints.maxVehicleCapacityKg - total).toFixed(2)),
          pickupWindowStart: listing.pickupWindowStart,
          pickupWindowEnd: listing.pickupWindowEnd,
          meetsMinimumViable:
            constraints.minViableQuantityKg !== undefined ? total >= constraints.minViableQuantityKg : true
        });
      }
    }

    return groups;
  }

  static computeConfirmedQuantityKg(members: PoolMemberStatusRecord[]): number {
    return Number(
      members
        .filter((m) => m.membershipStatus === 'CONFIRMED')
        .reduce((sum, m) => sum + m.quantityKg, 0)
        .toFixed(2)
    );
  }

  static validateVehicleCapacity(confirmedQuantityKg: number, vehicleCapacityKg: number): {
    valid: boolean;
    reason?: string;
  } {
    if (vehicleCapacityKg <= 0) {
      return { valid: false, reason: 'Vehicle capacity must be positive.' };
    }
    if (confirmedQuantityKg <= 0) {
      return { valid: false, reason: 'No confirmed farmer quantity in pool.' };
    }
    if (confirmedQuantityKg > vehicleCapacityKg) {
      return {
        valid: false,
        reason: `Confirmed quantity (${confirmedQuantityKg} kg) exceeds vehicle capacity (${vehicleCapacityKg} kg).`
      };
    }
    return { valid: true };
  }
}
