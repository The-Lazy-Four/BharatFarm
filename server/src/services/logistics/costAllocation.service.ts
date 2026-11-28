export interface FarmerCostAllocationInput {
  farmerUserId: string;
  quantityKg: number;
  detourKm?: number;
  expectedRevenueInr?: number;
}

export interface GroupCostAllocationRequest {
  transporterQuotationInr: number;
  loadingUnloadingInr: number;
  otherVerifiedChargesInr?: number;
  farmers: FarmerCostAllocationInput[];
}

export interface FarmerCostShare {
  farmerUserId: string;
  quantityKg: number;
  quantitySharePercent: number;
  allocatedTransportCostInr: number;
  expectedNetEarningInr: number | null;
}

export interface GroupCostAllocationResult {
  totalGroupCostInr: number;
  totalQuantityKg: number;
  allocationMethod: string;
  shares: FarmerCostShare[];
}

export class CostAllocationService {
  static allocateGroupCost(input: GroupCostAllocationRequest): GroupCostAllocationResult {
    if (input.farmers.length === 0) {
      throw new Error('Cannot allocate cost for an empty farmer group.');
    }

    const totalGroupCostInr = Number(
      (
        input.transporterQuotationInr +
        input.loadingUnloadingInr +
        (input.otherVerifiedChargesInr ?? 0)
      ).toFixed(2)
    );
    const totalQuantityKg = input.farmers.reduce((sum, f) => sum + f.quantityKg, 0);
    if (totalQuantityKg <= 0) {
      throw new Error('Total group quantity must be positive.');
    }

    const totalDetourKm = input.farmers.reduce((sum, f) => sum + (f.detourKm ?? 0), 0);
    const useDetourWeight = totalDetourKm > 0;
    const allocationMethod = useDetourWeight
      ? '80% quantity-proportional + 20% pickup-detour-proportional'
      : '100% quantity-proportional';

    const rawShares = input.farmers.map((f) => {
      const qtyRatio = f.quantityKg / totalQuantityKg;
      const weight = useDetourWeight ? 0.8 * qtyRatio + 0.2 * ((f.detourKm ?? 0) / totalDetourKm) : qtyRatio;
      const cost = Number((totalGroupCostInr * weight).toFixed(2));
      return {
        farmerUserId: f.farmerUserId,
        quantityKg: f.quantityKg,
        quantitySharePercent: Number((qtyRatio * 100).toFixed(2)),
        allocatedTransportCostInr: cost,
        expectedNetEarningInr:
          f.expectedRevenueInr !== undefined ? Number((f.expectedRevenueInr - cost).toFixed(2)) : null
      };
    });

    // Adjust rounding difference on the largest-quantity farmer so sum === totalGroupCostInr
    const allocatedSum = rawShares.reduce((s, r) => s + r.allocatedTransportCostInr, 0);
    const diff = Number((totalGroupCostInr - allocatedSum).toFixed(2));
    if (diff !== 0) {
      let maxIdx = 0;
      for (let i = 1; i < rawShares.length; i++) {
        if (rawShares[i].quantityKg > rawShares[maxIdx].quantityKg) maxIdx = i;
      }
      rawShares[maxIdx].allocatedTransportCostInr = Number(
        (rawShares[maxIdx].allocatedTransportCostInr + diff).toFixed(2)
      );
      if (rawShares[maxIdx].expectedNetEarningInr !== null && input.farmers[maxIdx].expectedRevenueInr !== undefined) {
        rawShares[maxIdx].expectedNetEarningInr = Number(
          ((input.farmers[maxIdx].expectedRevenueInr as number) - rawShares[maxIdx].allocatedTransportCostInr).toFixed(2)
        );
      }
    }

    return {
      totalGroupCostInr,
      totalQuantityKg: Number(totalQuantityKg.toFixed(2)),
      allocationMethod,
      shares: rawShares
    };
  }
}
