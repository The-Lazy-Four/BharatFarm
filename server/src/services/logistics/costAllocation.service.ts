import { Decimal } from 'decimal.js';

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

    const totalGroupCostDec = new Decimal(input.transporterQuotationInr)
      .plus(input.loadingUnloadingInr)
      .plus(input.otherVerifiedChargesInr ?? 0)
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const totalGroupCostInr = totalGroupCostDec.toNumber();
    const totalPaise = totalGroupCostDec.mul(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();

    const totalQuantityKgDec = input.farmers.reduce(
      (sum, f) => sum.plus(new Decimal(f.quantityKg)),
      new Decimal(0)
    );
    const totalQuantityKg = totalQuantityKgDec.toNumber();
    if (totalQuantityKg <= 0) {
      throw new Error('Total group quantity must be positive.');
    }

    const totalDetourKmDec = input.farmers.reduce(
      (sum, f) => sum.plus(new Decimal(f.detourKm ?? 0)),
      new Decimal(0)
    );
    const useDetourWeight = totalDetourKmDec.gt(0);
    const allocationMethod = useDetourWeight
      ? '80% quantity-proportional + 20% pickup-detour-proportional (largest-remainder paise)'
      : '100% quantity-proportional (largest-remainder paise)';

    const exactPaise = input.farmers.map((f) => {
      const qtyRatio = new Decimal(f.quantityKg).div(totalQuantityKgDec);
      const weight = useDetourWeight
        ? new Decimal(0.8).mul(qtyRatio).plus(new Decimal(0.2).mul(new Decimal(f.detourKm ?? 0).div(totalDetourKmDec)))
        : qtyRatio;
      const exact = new Decimal(totalPaise).mul(weight);
      const floored = exact.floor().toNumber();
      const remainder = exact.minus(floored).toNumber();
      return { f, qtyRatio, floored, remainder };
    });

    let remainingPaise = totalPaise - exactPaise.reduce((s, x) => s + x.floored, 0);
    const sortedIndices = exactPaise
      .map((_, idx) => idx)
      .sort((a, b) => {
        const diff = exactPaise[b].remainder - exactPaise[a].remainder;
        if (Math.abs(diff) > 1e-12) return diff;
        return exactPaise[a].f.farmerUserId.localeCompare(exactPaise[b].f.farmerUserId);
      });

    for (let i = 0; i < remainingPaise; i++) {
      exactPaise[sortedIndices[i % sortedIndices.length]].floored += 1;
    }

    const shares: FarmerCostShare[] = exactPaise.map(({ f, qtyRatio, floored }) => {
      const cost = new Decimal(floored).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
      return {
        farmerUserId: f.farmerUserId,
        quantityKg: f.quantityKg,
        quantitySharePercent: qtyRatio.mul(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
        allocatedTransportCostInr: cost,
        expectedNetEarningInr:
          f.expectedRevenueInr !== undefined
            ? new Decimal(f.expectedRevenueInr).minus(cost).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber()
            : null,
      };
    });

    return {
      totalGroupCostInr,
      totalQuantityKg: totalQuantityKgDec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
      allocationMethod,
      shares,
    };
  }
}
