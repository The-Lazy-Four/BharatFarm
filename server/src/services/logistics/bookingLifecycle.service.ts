export type BookingLifecycleStatus =
  | 'BOOKING_CONFIRMED'
  | 'ROUTE_GENERATED'
  | 'PICKUP_IN_PROGRESS'
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'SALE_RECORDED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'FAILED';

const ALLOWED_TRANSITIONS: Record<BookingLifecycleStatus, BookingLifecycleStatus[]> = {
  BOOKING_CONFIRMED: ['ROUTE_GENERATED', 'CANCELLED', 'FAILED'],
  ROUTE_GENERATED: ['PICKUP_IN_PROGRESS', 'CANCELLED', 'FAILED'],
  PICKUP_IN_PROGRESS: ['IN_TRANSIT', 'CANCELLED', 'FAILED'],
  IN_TRANSIT: ['DELIVERED', 'FAILED'],
  DELIVERED: ['SALE_RECORDED', 'FAILED'],
  SALE_RECORDED: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
  FAILED: []
};

export interface ActualSaleInput {
  estimatedQuantityKg: number;
  actualQuantitySoldKg: number;
  estimatedSellingPricePerKg: number;
  actualSellingPricePerKg: number;
  estimatedTransportCostInr: number;
  actualTransportCostInr: number;
  loadingUnloadingInr: number;
  marketFeesInr: number;
  packagingCostInr: number;
  otherExpensesInr?: number;
  estimatedNetReturnInr: number;
}

export interface EstimateVsActualComparison {
  grossRevenueInr: number;
  totalActualExpensesInr: number;
  actualNetReturnInr: number;
  quantityVarianceKg: number;
  priceVariancePerKg: number;
  transportCostVarianceInr: number;
  netReturnVarianceInr: number;
}

export interface DecisionLogEntry {
  decisionType: 'MARKET_SELECTION' | 'FARMER_GROUPING' | 'ROUTE_OPTIMIZATION' | 'TRANSPORTER_SELECTION';
  entityId?: string;
  actorUserId?: string;
  decisionContext: Record<string, unknown>;
  availableActions: unknown[];
  selectedAction: Record<string, unknown>;
  recommendationReason: string;
  constraints: Record<string, unknown>;
  estimatedOutcome: Record<string, unknown>;
  actualOutcome?: Record<string, unknown> | null;
  decisionTimestamp: string;
}

export class BookingLifecycleService {
  static canTransition(from: BookingLifecycleStatus, to: BookingLifecycleStatus): boolean {
    return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
  }

  static assertTransition(from: BookingLifecycleStatus, to: BookingLifecycleStatus): void {
    if (!this.canTransition(from, to)) {
      throw new Error(`Invalid booking lifecycle transition from ${from} to ${to}.`);
    }
  }

  static computeActualSaleOutcome(input: ActualSaleInput): EstimateVsActualComparison {
    const grossRevenueInr = Number((input.actualQuantitySoldKg * input.actualSellingPricePerKg).toFixed(2));
    const totalActualExpensesInr = Number(
      (
        input.actualTransportCostInr +
        input.loadingUnloadingInr +
        input.marketFeesInr +
        input.packagingCostInr +
        (input.otherExpensesInr ?? 0)
      ).toFixed(2)
    );
    const actualNetReturnInr = Number((grossRevenueInr - totalActualExpensesInr).toFixed(2));

    return {
      grossRevenueInr,
      totalActualExpensesInr,
      actualNetReturnInr,
      quantityVarianceKg: Number((input.actualQuantitySoldKg - input.estimatedQuantityKg).toFixed(2)),
      priceVariancePerKg: Number((input.actualSellingPricePerKg - input.estimatedSellingPricePerKg).toFixed(2)),
      transportCostVarianceInr: Number((input.actualTransportCostInr - input.estimatedTransportCostInr).toFixed(2)),
      netReturnVarianceInr: Number((actualNetReturnInr - input.estimatedNetReturnInr).toFixed(2))
    };
  }

  static createDecisionLog(
    params: Omit<DecisionLogEntry, 'decisionTimestamp'>
  ): DecisionLogEntry {
    return {
      ...params,
      decisionTimestamp: new Date().toISOString()
    };
  }
}
