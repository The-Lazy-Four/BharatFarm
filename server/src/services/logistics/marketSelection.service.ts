import { MandiPriceRecord } from '../mandiPrice.service.js';
import { WeatherData } from '../climateRisk/weatherProvider.js';
import { RlMarketRecommendationService } from './rlMarketRecommendation.service.js';

export interface MarketCandidateInput {
  mandiId: string;
  marketName: string;
  district: string;
  state: string;
  latitude: number;
  longitude: number;
  priceRecord?: MandiPriceRecord | null;
  verifiedBuyerOfferPerKg?: number | null;
  verifiedBuyerDemandKg?: number | null;
  roadDistanceKm?: number | null;
  estimatedTravelTimeMin?: number | null;
  estimatedTransportCostInr?: number | null;
  loadingUnloadingCostInr?: number | null;
  marketFeesInr?: number | null;
  packagingCostInr?: number | null;
  expectedSpoilagePercent?: number | null;
  arrivalsTonnes?: number | null;
  /** Explicit operational confirmation; never infer transporter availability from a route. */
  transporterAvailable?: boolean;
  poolAvailable?: boolean;
  poolRemainingKg?: number;
  poolUtilization?: number;
  roadAccessible?: boolean;
}

export interface FarmerListingContext {
  commodity: string;
  variety?: string;
  grade?: string;
  quantityKg: number;
  farmgateOfferPerKg?: number | null;
  farmerId?: string;
  inventoryAgeDays?: number;
  weather?: WeatherData | null;
  now?: Date;
}

export interface MarketEvaluationResult {
  mandiId: string;
  marketName: string;
  district: string;
  state: string;
  commodityCompatible: boolean;
  varietyCompatible: boolean;
  priceSource: string;
  priceUpdatedAt: string | null;
  priceStale: boolean;
  uncertaintyLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  uncertaintyReasons: string[];
  incomplete: boolean;
  missingFields: string[];
  weatherRiskLevel: 'LOW' | 'MODERATE' | 'HIGH';
  weatherRiskNote: string;
  expectedSellableQuantityKg: number;
  expectedRealizationPricePerKg: number | null;
  expectedRevenueInr: number | null;
  totalEstimatedCostInr: number | null;
  expectedLossInr: number | null;
  expectedNetReturnInr: number | null;
  farmgateNetReturnInr: number | null;
  beatsFarmgateOffer: boolean | null;
  roadDistanceKm: number | null;
  estimatedTravelTimeMin: number | null;
  explanation: string;
}

export interface MarketRecommendationResponse {
  recommendedMarket: MarketEvaluationResult | null;
  alternatives: MarketEvaluationResult[];
  farmgateComparison: {
    offeredPricePerKg: number | null;
    totalFarmgateReturnInr: number | null;
  };
  recommendationStatus: 'RECOMMENDED' | 'INCOMPLETE_ESTIMATES' | 'NO_ELIGIBLE_MARKET';
}

export function assessWeatherTransportRisk(weather?: WeatherData | null): {
  level: 'LOW' | 'MODERATE' | 'HIGH';
  note: string;
  spoilageAdderPercent: number;
} {
  if (!weather) {
    return {
      level: 'MODERATE',
      note: 'Weather forecast unavailable; weather transport risk cannot be verified.',
      spoilageAdderPercent: 0
    };
  }

  const rainMm = weather.expectedRainfallMm ?? 0;
  const rainProb = weather.rainfallProbability ?? 0;
  const wind = weather.windSpeedKmh ?? 0;

  if (rainMm >= 25 || rainProb >= 75 || wind >= 45) {
    return {
      level: 'HIGH',
      note: `High weather risk (${rainMm}mm rain, ${rainProb}% prob, ${wind} km/h wind). May increase spoilage or delay transit; road conditions not confirmed.`,
      spoilageAdderPercent: 3.0
    };
  }
  if (rainMm >= 8 || rainProb >= 45 || wind >= 25) {
    return {
      level: 'MODERATE',
      note: `Moderate weather risk (${rainMm}mm rain, ${rainProb}% prob). Cover cargo during transit.`,
      spoilageAdderPercent: 1.0
    };
  }
  return {
    level: 'LOW',
    note: 'Favorable weather conditions for transport.',
    spoilageAdderPercent: 0
  };
}

function isPriceStale(arrivalDateStr: string | null | undefined, now: Date): boolean {
  if (!arrivalDateStr) return true;
  // AGMARKNET arrival dates are commonly DD/MM/YYYY; Date(string) does not
  // parse that format consistently across Node runtimes.
  const slashDate = /^(\\d{1,2})\\/(\\d{1,2})\\/(\\d{4})$/.exec(arrivalDateStr.trim());
  const parsed = slashDate
    ? new Date(Number(slashDate[3]), Number(slashDate[2]) - 1, Number(slashDate[1]))
    : new Date(arrivalDateStr);
  if (Number.isNaN(parsed.getTime())) return true;
  const ageDays = (now.getTime() - parsed.getTime()) / (1000 * 60 * 60 * 24);
  return ageDays > 3;
}

export class MarketSelectionService {
  /**
   * RL-assisted market selection. The existing deterministic evaluation remains
   * the source of truth for eligibility and the fallback if optimizer is offline.
   * Only candidates with complete cost/price estimates AND explicit transport or
   * pool availability are sent to the optimizer.
   */
  static async evaluateMarketsWithRl(
    listing: FarmerListingContext,
    candidates: MarketCandidateInput[],
    options: { preferModel?: 'rule_baseline' | 'ppo_market_policy' } = {}
  ): Promise<MarketRecommendationResponse> {
    const baseline = this.evaluateMarkets(listing, candidates);
    if (!listing.farmerId) return baseline;

    const eligible = baseline.alternatives.concat(
      baseline.recommendedMarket ? [baseline.recommendedMarket] : []
    ).filter((e) =>
      e.commodityCompatible &&
      e.varietyCompatible &&
      !e.incomplete &&
      e.expectedNetReturnInr !== null &&
      e.expectedRealizationPricePerKg !== null
    );
    if (!eligible.length) return baseline;

    const sourceById = new Map(candidates.map((candidate) => [candidate.mandiId, candidate]));
    const weather = assessWeatherTransportRisk(listing.weather);
    const weatherRisk = weather.level === 'HIGH' ? 0.9 : weather.level === 'MODERATE' ? 0.5 : 0.1;

    const rlCandidates = eligible.flatMap((evaluation) => {
      const source = sourceById.get(evaluation.mandiId);
      if (!source ||
          source.roadDistanceKm == null ||
          source.estimatedTravelTimeMin == null ||
          source.estimatedTransportCostInr == null ||
          source.loadingUnloadingCostInr == null ||
          source.marketFeesInr == null ||
          source.packagingCostInr == null ||
          source.expectedSpoilagePercent == null) return [];

      // A candidate is actionable only when a transporter or a sufficiently
      // large shared pool is explicitly confirmed by upstream logistics data.
      const poolAvailable = source.poolAvailable === true &&
        (source.poolRemainingKg ?? 0) >= listing.quantityKg;
      const transporterAvailable = source.transporterAvailable === true;
      if (!poolAvailable && !transporterAvailable) return [];

      return [{
        market_id: evaluation.mandiId,
        market_name: evaluation.marketName,
        modal_price_per_kg_inr: evaluation.expectedRealizationPricePerKg as number,
        road_distance_km: source.roadDistanceKm,
        road_duration_min: source.estimatedTravelTimeMin,
        estimated_transport_cost_inr: source.estimatedTransportCostInr,
        additional_costs_inr: source.loadingUnloadingCostInr +
          source.marketFeesInr + source.packagingCostInr,
        spoilage_percent: Math.min(100, source.expectedSpoilagePercent + weather.spoilageAdderPercent),
        pool_available: poolAvailable,
        pool_remaining_kg: source.poolRemainingKg ?? 0,
        pool_utilization: source.poolUtilization ?? 0,
        transporter_available: transporterAvailable,
        is_road_accessible: source.roadAccessible !== false,
        has_valid_price: !evaluation.priceStale || evaluation.priceSource === 'Verified Buyer Offer'
      }];
    });

    if (!rlCandidates.length) return baseline;

    const rl = await RlMarketRecommendationService.recommend({
      farmer_id: listing.farmerId,
      crop: listing.commodity,
      quantity_kg: listing.quantityKg,
      inventory_age_days: listing.inventoryAgeDays ?? 0,
      weather_risk: weatherRisk,
      candidates: rlCandidates,
      prefer_model: options.preferModel ?? 'rule_baseline'
    });
    if (!rl.available || !rl.data.recommended_market_id) return baseline;

    const selected = eligible.find((e) => e.mandiId === rl.data.recommended_market_id);
    if (!selected) return baseline;

    return {
      ...baseline,
      recommendedMarket: selected,
      alternatives: baseline.alternatives
        .filter((e) => e.mandiId !== selected.mandiId)
        .sort((a, b) => (b.expectedNetReturnInr ?? -Infinity) - (a.expectedNetReturnInr ?? -Infinity))
    };
  }

  static evaluateMarkets(
    listing: FarmerListingContext,
    candidates: MarketCandidateInput[]
  ): MarketRecommendationResponse {
    const now = listing.now ?? new Date();
    const weatherRisk = assessWeatherTransportRisk(listing.weather);

    const farmgateNetReturnInr =
      listing.farmgateOfferPerKg !== undefined && listing.farmgateOfferPerKg !== null
        ? Number((listing.quantityKg * listing.farmgateOfferPerKg).toFixed(2))
        : null;

    const evaluations: MarketEvaluationResult[] = candidates.map((c) => {
      const missingFields: string[] = [];
      const uncertaintyReasons: string[] = [];

      const commodityCompatible = c.priceRecord
        ? c.priceRecord.commodity.toLowerCase() === listing.commodity.toLowerCase()
        : true;
      const varietyCompatible =
        !listing.variety ||
        !c.priceRecord?.variety ||
        c.priceRecord.variety.toLowerCase() === 'unknown' ||
        c.priceRecord.variety.toLowerCase() === listing.variety.toLowerCase();

      // Determine realization price: verified buyer offer takes precedence over mandi modal price
      let expectedRealizationPricePerKg: number | null = null;
      let priceSource = 'UNAVAILABLE';
      let priceUpdatedAt: string | null = null;
      let priceStale = true;

      if (c.verifiedBuyerOfferPerKg !== undefined && c.verifiedBuyerOfferPerKg !== null) {
        expectedRealizationPricePerKg = c.verifiedBuyerOfferPerKg;
        priceSource = 'Verified Buyer Offer';
        priceUpdatedAt = now.toISOString();
        priceStale = false;
      } else if (c.priceRecord && c.priceRecord.modalPrice !== null) {
        // AGMARKNET prices are typically INR per quintal (100 kg)
        expectedRealizationPricePerKg = Number((c.priceRecord.modalPrice / 100).toFixed(2));
        priceSource = 'Government of India — data.gov.in / AGMARKNET';
        priceUpdatedAt = c.priceRecord.arrivalDate || null;
        priceStale = isPriceStale(c.priceRecord.arrivalDate, now);
        uncertaintyReasons.push('No verified buyer offer; using mandi modal price estimate.');
        if (priceStale) {
          uncertaintyReasons.push(`Mandi price data is stale (arrival date: ${priceUpdatedAt ?? 'unknown'}).`);
        }
      } else {
        missingFields.push('realizationPrice');
        uncertaintyReasons.push('Neither verified buyer offer nor mandi modal price is available.');
      }

      if (c.roadDistanceKm === undefined || c.roadDistanceKm === null) missingFields.push('roadDistanceKm');
      if (c.estimatedTransportCostInr === undefined || c.estimatedTransportCostInr === null) {
        missingFields.push('estimatedTransportCostInr');
      }
      if (c.loadingUnloadingCostInr === undefined || c.loadingUnloadingCostInr === null) {
        missingFields.push('loadingUnloadingCostInr');
      }
      if (c.marketFeesInr === undefined || c.marketFeesInr === null) missingFields.push('marketFeesInr');
      if (c.packagingCostInr === undefined || c.packagingCostInr === null) missingFields.push('packagingCostInr');

      const baseSpoilage = c.expectedSpoilagePercent ?? 0;
      if (c.expectedSpoilagePercent === undefined || c.expectedSpoilagePercent === null) {
        missingFields.push('expectedSpoilagePercent');
      }
      const totalSpoilagePct = Math.min(100, baseSpoilage + weatherRisk.spoilageAdderPercent);
      const expectedSellableQuantityKg = Number(
        (listing.quantityKg * (1 - totalSpoilagePct / 100)).toFixed(2)
      );

      const incomplete = missingFields.length > 0;

      let expectedRevenueInr: number | null = null;
      let totalEstimatedCostInr: number | null = null;
      let expectedLossInr: number | null = null;
      let expectedNetReturnInr: number | null = null;

      if (!incomplete && expectedRealizationPricePerKg !== null) {
        expectedRevenueInr = Number((expectedSellableQuantityKg * expectedRealizationPricePerKg).toFixed(2));
        expectedLossInr = Number(
          ((listing.quantityKg - expectedSellableQuantityKg) * expectedRealizationPricePerKg).toFixed(2)
        );
        totalEstimatedCostInr = Number(
          (
            (c.estimatedTransportCostInr as number) +
            (c.loadingUnloadingCostInr as number) +
            (c.marketFeesInr as number) +
            (c.packagingCostInr as number)
          ).toFixed(2)
        );
        expectedNetReturnInr = Number((expectedRevenueInr - totalEstimatedCostInr).toFixed(2));
      }

      const uncertaintyLevel: 'LOW' | 'MEDIUM' | 'HIGH' =
        incomplete || priceStale || !c.verifiedBuyerOfferPerKg
          ? incomplete || priceStale
            ? 'HIGH'
            : 'MEDIUM'
          : 'LOW';

      const beatsFarmgateOffer =
        expectedNetReturnInr !== null && farmgateNetReturnInr !== null
          ? expectedNetReturnInr > farmgateNetReturnInr
          : null;

      const explanation = incomplete
        ? `Incomplete estimate for ${c.marketName}: missing ${missingFields.join(', ')}. Cannot assume missing expenses are zero.`
        : `Estimated net return ₹${expectedNetReturnInr} after ₹${totalEstimatedCostInr} total costs (${c.roadDistanceKm} km). Source: ${priceSource}. ${weatherRisk.note}`;

      return {
        mandiId: c.mandiId,
        marketName: c.marketName,
        district: c.district,
        state: c.state,
        commodityCompatible,
        varietyCompatible,
        priceSource,
        priceUpdatedAt,
        priceStale,
        uncertaintyLevel,
        uncertaintyReasons,
        incomplete,
        missingFields,
        weatherRiskLevel: weatherRisk.level,
        weatherRiskNote: weatherRisk.note,
        expectedSellableQuantityKg,
        expectedRealizationPricePerKg,
        expectedRevenueInr,
        totalEstimatedCostInr,
        expectedLossInr,
        expectedNetReturnInr,
        farmgateNetReturnInr,
        beatsFarmgateOffer,
        roadDistanceKm: c.roadDistanceKm ?? null,
        estimatedTravelTimeMin: c.estimatedTravelTimeMin ?? null,
        explanation
      };
    });

    const eligible = evaluations
      .filter((e) => e.commodityCompatible && e.varietyCompatible && !e.incomplete && e.expectedNetReturnInr !== null)
      .sort((a, b) => (b.expectedNetReturnInr ?? -Infinity) - (a.expectedNetReturnInr ?? -Infinity));

    const recommendedMarket = eligible[0] ?? null;
    const alternatives = evaluations.filter((e) => e.mandiId !== recommendedMarket?.mandiId);

    const recommendationStatus = recommendedMarket
      ? 'RECOMMENDED'
      : evaluations.some((e) => e.incomplete)
      ? 'INCOMPLETE_ESTIMATES'
      : 'NO_ELIGIBLE_MARKET';

    return {
      recommendedMarket,
      alternatives,
      farmgateComparison: {
        offeredPricePerKg: listing.farmgateOfferPerKg ?? null,
        totalFarmgateReturnInr: farmgateNetReturnInr
      },
      recommendationStatus
    };
  }
}
