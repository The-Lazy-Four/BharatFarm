import { MandiPriceRecord } from '../mandiPrice.service.js';
import { WeatherData } from '../climateRisk/weatherProvider.js';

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
}

export interface FarmerListingContext {
  commodity: string;
  variety?: string;
  grade?: string;
  quantityKg: number;
  farmgateOfferPerKg?: number | null;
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
  const parsed = new Date(arrivalDateStr);
  if (Number.isNaN(parsed.getTime())) return true;
  const ageDays = (now.getTime() - parsed.getTime()) / (1000 * 60 * 60 * 24);
  return ageDays > 3;
}

export class MarketSelectionService {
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
