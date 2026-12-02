import { Decimal } from 'decimal.js';
import { MandiPriceRecord } from './mandiPrice.service.js';

export const CALCULATION_VERSION = 'net-profit-v1.0.0';
const KG_PER_QUINTAL = new Decimal(100);

export interface VerifiedBuyerOrderInput {
  orderId: string;
  mandiName: string;
  district: string;
  state: string;
  commodity: string;
  variety?: string;
  grade?: string;
  requiredQuantityQuintals: number;
  offeredPricePerQuintal: number;
  deliveryWindowEnd: string;
  isVerified: boolean;
  status: 'OPEN' | 'PARTIALLY_FILLED' | 'FILLED' | 'EXPIRED' | 'CANCELLED';
}

export interface TransportQuoteInput {
  quoteId?: string;
  providerId?: string;
  vehicleId?: string;
  poolId?: string;
  quotedAmountInr: number;
  validUntil: string;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'EXPIRED' | 'WITHDRAWN';
  isUserEstimate?: boolean;
}

export interface PoolMemberQuantity {
  farmerId: string;
  quantityQuintals: number;
  status?: 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'LEFT';
}

export interface PooledAllocationResult {
  allocationMethod: 'LARGEST_REMAINDER_PAISE_BASELINE';
  allocationVersion: string;
  quoteId?: string;
  totalQuoteInr: number;
  totalPaise: number;
  totalPoolQuintals: number;
  allocations: Array<{
    farmerId: string;
    quantityQuintals: number;
    shareFraction: number;
    allocatedPaise: number;
    allocatedCostInr: number;
  }>;
}

export interface LossEstimateInput {
  lossFraction: number; // e.g., 0.03 for 3%
  source: string;
  timestamp: string;
}

export interface VerifiedCostsInput {
  loadingInr?: number;
  unloadingInr?: number;
  packagingInr?: number;
  mandiFeePercent?: number;
  mandiFeeFixedInr?: number;
  commissionPercent?: number;
  commissionFixedInr?: number;
  otherVerifiedCostsInr?: number;
}

export interface NetProfitCompareRequest {
  farmerId?: string;
  commodity: string;
  variety?: string;
  grade?: string;
  quantityValue: number;
  quantityUnit: 'quintal' | 'kg';
  nowIso?: string;
  mandiPrices: MandiPriceRecord[];
  buyerOrders?: VerifiedBuyerOrderInput[];
  individualQuote?: TransportQuoteInput | null;
  pooledQuote?: TransportQuoteInput | null;
  poolMembers?: PoolMemberQuantity[];
  lossEstimate?: LossEstimateInput | null;
  costs?: VerifiedCostsInput;
}

export interface MarketFinancialBreakdown {
  market: string;
  district: string;
  state: string;
  priceSource: 'VERIFIED_BUYER_ORDER' | 'LIVE_AGMARKNET_MODAL';
  priceSourceId?: string;
  arrivalDate?: string;
  expectedPricePerQuintalInr: number;
  observedMinPriceInr: number | null;
  observedMaxPriceInr: number | null;
  harvestedQuintals: number;
  lossStatus: 'EXPLICIT_ESTIMATE' | 'UNAVAILABLE';
  lossFraction: number;
  estimatedLossQuintals: number;
  saleableQuintals: number;
  grossRevenueInr: number;
  costBreakdown: {
    transportShareInr: number | null;
    loadingInr: number;
    unloadingInr: number;
    packagingInr: number;
    mandiFeesInr: number;
    commissionInr: number;
    otherVerifiedCostsInr: number;
    totalCostInr: number;
  };
  netReturnInr: number;
  netReturnPerHarvestedQuintalInr: number;
  netReturnPerSaleableQuintalInr: number;
  breakEvenPricePerQuintalInr: number;
  completenessStatus: 'COMPLETE' | 'PROVISIONAL';
  missingInputs: string[];
}

export interface ExcludedMarket {
  market: string;
  district: string;
  reason: string;
}

export interface NetProfitCompareResponse {
  calculationVersion: string;
  calculatedAt: string;
  commodity: string;
  harvestedQuintals: number;
  individualResults: MarketFinancialBreakdown[];
  pooledResults: MarketFinancialBreakdown[];
  poolingAllocation: PooledAllocationResult | null;
  poolingBenefitInr: number | null;
  poolingBenefitStatus: 'CALCULATED' | 'UNAVAILABLE_MISSING_INPUTS';
  recommendedMarket: MarketFinancialBreakdown | null;
  excludedMarkets: ExcludedMarket[];
  explanation: string;
}

function round2(d: Decimal): number {
  return Number(d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2));
}

export class NetProfitService {
  static kgToQuintals(kg: number): number {
    if (!Number.isFinite(kg) || kg <= 0) {
      throw new Error('Quantity in kg must be a positive number');
    }
    return new Decimal(kg).div(KG_PER_QUINTAL).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toNumber();
  }

  static quintalsToKg(quintals: number): number {
    if (!Number.isFinite(quintals) || quintals <= 0) {
      throw new Error('Quantity in quintals must be a positive number');
    }
    return new Decimal(quintals).mul(KG_PER_QUINTAL).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
  }

  /**
   * Deterministic largest-remainder paise allocation across confirmed pool members.
   * Ensures sum(allocatedPaise) === totalPaise exactly.
   */
  static allocatePooledTransportCost(
    totalQuoteInr: number,
    members: PoolMemberQuantity[],
    quoteId?: string
  ): PooledAllocationResult {
    if (!Number.isFinite(totalQuoteInr) || totalQuoteInr <= 0) {
      throw new Error('Total transport quote must be positive');
    }
    const eligibleMembers = members.filter(m => !m.status || m.status === 'CONFIRMED');
    if (!eligibleMembers.length) {
      throw new Error('At least one confirmed pool member is required for pooled allocation');
    }

    const totalQty = eligibleMembers.reduce((acc, m) => {
      if (!Number.isFinite(m.quantityQuintals) || m.quantityQuintals <= 0) {
        throw new Error(`Invalid quantity for member ${m.farmerId}`);
      }
      return acc.plus(m.quantityQuintals);
    }, new Decimal(0));

    if (totalQty.lte(0)) {
      throw new Error('Total pool weight must be positive');
    }

    const quoteDec = new Decimal(totalQuoteInr).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const totalPaise = quoteDec.mul(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();

    const rawItems = eligibleMembers.map((m) => {
      const qtyDec = new Decimal(m.quantityQuintals);
      const share = qtyDec.div(totalQty);
      const exactPaise = new Decimal(totalPaise).mul(qtyDec).div(totalQty);
      const floorPaise = exactPaise.floor().toNumber();
      const remainder = exactPaise.minus(floorPaise);
      return {
        farmerId: m.farmerId,
        quantityQuintals: m.quantityQuintals,
        shareFraction: Number(share.toDecimalPlaces(6, Decimal.ROUND_HALF_UP).toFixed(6)),
        floorPaise,
        remainder,
      };
    });

    const allocatedFloorSum = rawItems.reduce((acc, item) => acc + item.floorPaise, 0);
    let remainingPaise = totalPaise - allocatedFloorSum;

    const sortedIndices = rawItems
      .map((item, idx) => ({ idx, remainder: item.remainder, farmerId: item.farmerId }))
      .sort((a, b) => {
        const cmp = b.remainder.comparedTo(a.remainder);
        if (cmp !== 0) return cmp;
        return a.farmerId.localeCompare(b.farmerId);
      });

    const extraPaise = new Array<number>(rawItems.length).fill(0);
    for (let i = 0; i < sortedIndices.length && remainingPaise > 0; i++) {
      extraPaise[sortedIndices[i].idx] += 1;
      remainingPaise -= 1;
    }

    const allocations = rawItems.map((item, idx) => {
      const allocatedPaise = item.floorPaise + extraPaise[idx];
      return {
        farmerId: item.farmerId,
        quantityQuintals: item.quantityQuintals,
        shareFraction: item.shareFraction,
        allocatedPaise,
        allocatedCostInr: Number(new Decimal(allocatedPaise).div(100).toFixed(2)),
      };
    });

    return {
      allocationMethod: 'LARGEST_REMAINDER_PAISE_BASELINE',
      allocationVersion: CALCULATION_VERSION,
      quoteId,
      totalQuoteInr: quoteDec.toNumber(),
      totalPaise,
      totalPoolQuintals: totalQty.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber(),
      allocations,
    };
  }

  private static isQuoteValid(quote: TransportQuoteInput | null | undefined, nowMs: number): quote is TransportQuoteInput {
    if (!quote) return false;
    if (!Number.isFinite(quote.quotedAmountInr) || quote.quotedAmountInr <= 0) return false;
    if (quote.status !== 'ACCEPTED' && !quote.isUserEstimate) return false;
    const validUntilMs = Date.parse(quote.validUntil);
    return Number.isFinite(validUntilMs) && validUntilMs > nowMs;
  }

  private static assertNonNegativeFinite(value: number, label: string): number {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      throw new Error(`${label} must be a finite non-negative number.`);
    }
    return value;
  }

  static normalizePriceToQuintal(price: number, unit: string): number {
    this.assertNonNegativeFinite(price, 'price');
    const normalized = unit.trim().toUpperCase();
    if (normalized === 'INR/QUINTAL' || normalized === 'RS/QUINTAL') {
      return price;
    }
    if (normalized === 'INR/KG' || normalized === 'RS/KG') {
      return new Decimal(price).mul(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
    }
    if (normalized === 'INR/MT' || normalized === 'RS/MT' || normalized === 'INR/TONNE') {
      return new Decimal(price).div(10).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
    }
    throw new Error(`Unsupported price unit: ${unit}`);
  }

  private static calculateBreakdown(params: {
    market: string;
    district: string;
    state: string;
    priceSource: 'VERIFIED_BUYER_ORDER' | 'LIVE_AGMARKNET_MODAL';
    priceSourceId?: string;
    arrivalDate?: string;
    expectedPricePerQuintalInr: number;
    observedMinPriceInr: number | null;
    observedMaxPriceInr: number | null;
    harvestedQuintals: number;
    transportShareInr: number | null;
    lossEstimate?: LossEstimateInput | null;
    costs?: VerifiedCostsInput;
  }): MarketFinancialBreakdown {
    const missingInputs: string[] = [];
    const qHarvested = new Decimal(this.assertNonNegativeFinite(params.harvestedQuintals, 'harvestedQuintals'));
    const expectedPrice = this.assertNonNegativeFinite(params.expectedPricePerQuintalInr, 'expectedPricePerQuintalInr');

    let lossFraction = new Decimal(0);
    let lossStatus: 'EXPLICIT_ESTIMATE' | 'UNAVAILABLE' = 'UNAVAILABLE';
    if (params.lossEstimate !== undefined && params.lossEstimate !== null) {
      if (
        !Number.isFinite(params.lossEstimate.lossFraction) ||
        params.lossEstimate.lossFraction < 0 ||
        params.lossEstimate.lossFraction >= 1
      ) {
        throw new Error('lossFraction must be a finite number in [0, 1).');
      }
      lossFraction = new Decimal(params.lossEstimate.lossFraction);
      lossStatus = 'EXPLICIT_ESTIMATE';
    } else {
      missingInputs.push('post_harvest_loss_estimate');
    }

    const qSaleable = qHarvested.mul(new Decimal(1).minus(lossFraction));
    const qLoss = qHarvested.minus(qSaleable);
    const price = new Decimal(expectedPrice);
    const grossRevenue = qSaleable.mul(price).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    if (params.transportShareInr === null) {
      missingInputs.push('accepted_transport_quote');
    } else {
      this.assertNonNegativeFinite(params.transportShareInr, 'transportShareInr');
    }

    const transportDec = new Decimal(params.transportShareInr ?? 0);
    const loadingDec = new Decimal(this.assertNonNegativeFinite(params.costs?.loadingInr ?? 0, 'loadingInr'));
    const unloadingDec = new Decimal(this.assertNonNegativeFinite(params.costs?.unloadingInr ?? 0, 'unloadingInr'));
    const packagingDec = new Decimal(this.assertNonNegativeFinite(params.costs?.packagingInr ?? 0, 'packagingInr'));
    const otherDec = new Decimal(this.assertNonNegativeFinite(params.costs?.otherVerifiedCostsInr ?? 0, 'otherVerifiedCostsInr'));

    const mandiFeeFixedDec = new Decimal(this.assertNonNegativeFinite(params.costs?.mandiFeeFixedInr ?? 0, 'mandiFeeFixedInr'));
    const mandiFeePct = new Decimal(this.assertNonNegativeFinite(params.costs?.mandiFeePercent ?? 0, 'mandiFeePercent'));
    const commissionFixedDec = new Decimal(this.assertNonNegativeFinite(params.costs?.commissionFixedInr ?? 0, 'commissionFixedInr'));
    const commissionPct = new Decimal(this.assertNonNegativeFinite(params.costs?.commissionPercent ?? 0, 'commissionPercent'));
    const combinedPctRate = mandiFeePct.plus(commissionPct).div(100);
    if (combinedPctRate.gte(1)) {
      throw new Error('Combined percentage fees (mandiFeePercent + commissionPercent) must be < 100%.');
    }

    const mandiFeesDec = mandiFeeFixedDec
      .plus(grossRevenue.mul(mandiFeePct.div(100)))
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    const commissionDec = commissionFixedDec
      .plus(grossRevenue.mul(commissionPct.div(100)))
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    const totalCost = transportDec
      .plus(loadingDec)
      .plus(unloadingDec)
      .plus(packagingDec)
      .plus(mandiFeesDec)
      .plus(commissionDec)
      .plus(otherDec)
      .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    const netReturn = grossRevenue.minus(totalCost).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const netPerHarvested = qHarvested.gt(0)
      ? netReturn.div(qHarvested).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      : new Decimal(0);
    const netPerSaleable = qSaleable.gt(0)
      ? netReturn.div(qSaleable).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      : new Decimal(0);
    const fixedCosts = transportDec
      .plus(loadingDec)
      .plus(unloadingDec)
      .plus(packagingDec)
      .plus(mandiFeeFixedDec)
      .plus(commissionFixedDec)
      .plus(otherDec);
    const breakEven = qSaleable.gt(0)
      ? fixedCosts.div(qSaleable.mul(new Decimal(1).minus(combinedPctRate))).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
      : new Decimal(0);

    return {
      market: params.market,
      district: params.district,
      state: params.state,
      priceSource: params.priceSource,
      priceSourceId: params.priceSourceId,
      arrivalDate: params.arrivalDate,
      expectedPricePerQuintalInr: round2(price),
      observedMinPriceInr: params.observedMinPriceInr,
      observedMaxPriceInr: params.observedMaxPriceInr,
      harvestedQuintals: Number(qHarvested.toFixed(4)),
      lossStatus,
      lossFraction: Number(lossFraction.toFixed(4)),
      estimatedLossQuintals: Number(qLoss.toFixed(4)),
      saleableQuintals: Number(qSaleable.toFixed(4)),
      grossRevenueInr: grossRevenue.toNumber(),
      costBreakdown: {
        transportShareInr: params.transportShareInr !== null ? round2(transportDec) : null,
        loadingInr: round2(loadingDec),
        unloadingInr: round2(unloadingDec),
        packagingInr: round2(packagingDec),
        mandiFeesInr: mandiFeesDec.toNumber(),
        commissionInr: commissionDec.toNumber(),
        otherVerifiedCostsInr: round2(otherDec),
        totalCostInr: totalCost.toNumber(),
      },
      netReturnInr: netReturn.toNumber(),
      netReturnPerHarvestedQuintalInr: netPerHarvested.toNumber(),
      netReturnPerSaleableQuintalInr: netPerSaleable.toNumber(),
      breakEvenPricePerQuintalInr: breakEven.toNumber(),
      completenessStatus: missingInputs.length === 0 ? 'COMPLETE' : 'PROVISIONAL',
      missingInputs,
    };
  }

  static compareMarkets(request: NetProfitCompareRequest): NetProfitCompareResponse {
    if (!request.commodity || !request.commodity.trim()) {
      throw new Error('Commodity is required');
    }
    if (!Number.isFinite(request.quantityValue) || request.quantityValue <= 0) {
      throw new Error('Harvest quantity must be positive');
    }

    const nowMs = request.nowIso ? Date.parse(request.nowIso) : Date.now();
    if (!Number.isFinite(nowMs)) {
      throw new Error('Invalid nowIso timestamp.');
    }
    const harvestedQuintals = request.quantityUnit === 'kg'
      ? this.kgToQuintals(request.quantityValue)
      : Number(new Decimal(request.quantityValue).toFixed(4));

    const targetCommodity = request.commodity.trim().toLowerCase();
    const targetVariety = request.variety?.trim().toLowerCase();
    const targetGrade = request.grade?.trim().toLowerCase();

    const excludedMarkets: ExcludedMarket[] = [];
    const eligiblePriceSources: Array<{
      market: string;
      district: string;
      state: string;
      priceSource: 'VERIFIED_BUYER_ORDER' | 'LIVE_AGMARKNET_MODAL';
      priceSourceId?: string;
      arrivalDate?: string;
      expectedPricePerQuintalInr: number;
      observedMinPriceInr: number | null;
      observedMaxPriceInr: number | null;
    }> = [];

    // 1. Evaluate verified, open buyer orders first
    for (const order of request.buyerOrders ?? []) {
      if (order.commodity.trim().toLowerCase() !== targetCommodity) {
        excludedMarkets.push({ market: order.mandiName, district: order.district, reason: 'Commodity mismatch (buyer order)' });
        continue;
      }
      if (!order.isVerified) {
        excludedMarkets.push({ market: order.mandiName, district: order.district, reason: 'Unverified buyer order' });
        continue;
      }
      if (order.status !== 'OPEN' && order.status !== 'PARTIALLY_FILLED') {
        excludedMarkets.push({ market: order.mandiName, district: order.district, reason: `Buyer order status is ${order.status}` });
        continue;
      }
      if (Date.parse(order.deliveryWindowEnd) <= nowMs) {
        excludedMarkets.push({ market: order.mandiName, district: order.district, reason: 'Expired buyer order' });
        continue;
      }
      if (targetVariety && order.variety && order.variety.trim().toLowerCase() !== targetVariety) {
        excludedMarkets.push({ market: order.mandiName, district: order.district, reason: 'Variety mismatch (buyer order)' });
        continue;
      }
      if (targetGrade && order.grade && order.grade.trim().toLowerCase() !== targetGrade) {
        excludedMarkets.push({ market: order.mandiName, district: order.district, reason: 'Grade mismatch (buyer order)' });
        continue;
      }
      eligiblePriceSources.push({
        market: order.mandiName,
        district: order.district,
        state: order.state,
        priceSource: 'VERIFIED_BUYER_ORDER',
        priceSourceId: order.orderId,
        expectedPricePerQuintalInr: order.offeredPricePerQuintal,
        observedMinPriceInr: null,
        observedMaxPriceInr: null,
      });
    }

    // 2. Evaluate fresh, live AGMARKNET records
    for (const rec of request.mandiPrices) {
      if (rec.commodity.trim().toLowerCase() !== targetCommodity) {
        continue;
      }
      if (rec.isHistorical || rec.recordSource === 'HISTORICAL_ARCHIVE') {
        excludedMarkets.push({ market: rec.market, district: rec.district, reason: 'Historical archive record cannot be used as live price' });
        continue;
      }
      if (rec.isStale) {
        excludedMarkets.push({ market: rec.market, district: rec.district, reason: 'Stale market price (>48h or invalid date)' });
        continue;
      }
      if (rec.suspicious || rec.modalPrice === null || rec.modalPrice <= 0) {
        excludedMarkets.push({ market: rec.market, district: rec.district, reason: 'Missing or invalid modal price' });
        continue;
      }
      if (targetVariety && rec.variety !== '—' && rec.variety.trim().toLowerCase() !== targetVariety) {
        excludedMarkets.push({ market: rec.market, district: rec.district, reason: 'Variety mismatch' });
        continue;
      }
      if (targetGrade && rec.grade !== '—' && rec.grade.trim().toLowerCase() !== targetGrade) {
        excludedMarkets.push({ market: rec.market, district: rec.district, reason: 'Grade mismatch' });
        continue;
      }

      let normalizedModalPrice: number;
      try {
        normalizedModalPrice = this.normalizePriceToQuintal(rec.modalPrice, rec.unit || 'INR/Quintal');
      } catch {
        excludedMarkets.push({
          market: rec.market,
          district: rec.district,
          reason: `Unsupported price unit: ${rec.unit}`,
        });
        continue;
      }

      eligiblePriceSources.push({
        market: rec.market,
        district: rec.district,
        state: rec.state,
        priceSource: 'LIVE_AGMARKNET_MODAL',
        arrivalDate: rec.arrivalDate,
        expectedPricePerQuintalInr: normalizedModalPrice,
        observedMinPriceInr: rec.minPrice,
        observedMaxPriceInr: rec.maxPrice,
      });
    }

    const individualTransportCost = this.isQuoteValid(request.individualQuote, nowMs)
      ? request.individualQuote.quotedAmountInr
      : null;

    let poolingAllocation: PooledAllocationResult | null = null;
    let pooledFarmerShare: number | null = null;
    if (this.isQuoteValid(request.pooledQuote, nowMs) && request.poolMembers?.length) {
      poolingAllocation = this.allocatePooledTransportCost(request.pooledQuote.quotedAmountInr, request.poolMembers);
      const targetFarmerId = request.farmerId ?? request.poolMembers[0].farmerId;
      const memberAlloc = poolingAllocation.allocations.find(a => a.farmerId === targetFarmerId);
      pooledFarmerShare = memberAlloc ? memberAlloc.allocatedCostInr : null;
    }

    const individualResults = eligiblePriceSources
      .map(src => this.calculateBreakdown({
        ...src,
        harvestedQuintals,
        transportShareInr: individualTransportCost,
        lossEstimate: request.lossEstimate,
        costs: request.costs,
      }))
      .sort((a, b) => b.netReturnInr - a.netReturnInr);

    const pooledResults = eligiblePriceSources
      .map(src => this.calculateBreakdown({
        ...src,
        harvestedQuintals,
        transportShareInr: pooledFarmerShare,
        lossEstimate: request.lossEstimate,
        costs: request.costs,
      }))
      .sort((a, b) => b.netReturnInr - a.netReturnInr);

    const topInd = individualResults.find(r => r.costBreakdown.transportShareInr !== null) ?? individualResults[0] ?? null;
    const topPool = pooledResults.find(r => r.costBreakdown.transportShareInr !== null) ?? pooledResults[0] ?? null;
    let poolingBenefitInr: number | null = null;
    let poolingBenefitStatus: 'CALCULATED' | 'UNAVAILABLE_MISSING_INPUTS' = 'UNAVAILABLE_MISSING_INPUTS';

    if (
      topInd &&
      topPool &&
      topInd.costBreakdown.transportShareInr !== null &&
      topPool.costBreakdown.transportShareInr !== null
    ) {
      poolingBenefitInr = round2(new Decimal(topPool.netReturnInr).minus(topInd.netReturnInr));
      poolingBenefitStatus = 'CALCULATED';
    }

    let recommendedMarket: MarketFinancialBreakdown | null = null;
    if (topPool && topPool.costBreakdown.transportShareInr !== null && (poolingBenefitInr === null || poolingBenefitInr > 0)) {
      recommendedMarket = topPool;
    } else if (topInd && topInd.costBreakdown.transportShareInr !== null) {
      recommendedMarket = topInd;
    } else {
      recommendedMarket = topPool ?? topInd;
    }

    const explanation = recommendedMarket
      ? `Recommended ${recommendedMarket.market} (${recommendedMarket.district}) with expected net return of ₹${recommendedMarket.netReturnInr.toFixed(2)} (${recommendedMarket.completenessStatus}).`
      : 'No eligible markets found with valid, fresh pricing for the specified commodity.';

    return {
      calculationVersion: CALCULATION_VERSION,
      calculatedAt: new Date(nowMs).toISOString(),
      commodity: request.commodity.trim(),
      harvestedQuintals,
      individualResults,
      pooledResults,
      poolingAllocation,
      poolingBenefitInr,
      poolingBenefitStatus,
      recommendedMarket,
      excludedMarkets,
      explanation,
    };
  }
}
