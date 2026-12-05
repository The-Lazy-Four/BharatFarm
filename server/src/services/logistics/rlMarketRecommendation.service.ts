/**
 * Authenticated client for the standalone BharatFarm RL market recommender.
 *
 * This module is intentionally separate from MarketSelectionService: callers
 * must explicitly map verified mandi/route data into the optimizer request.
 * The optimizer's rule_baseline remains the safe default.
 */

const OPTIMIZER_BASE_URL =
  process.env.OPTIMIZER_BASE_URL ||
  process.env.OPTIMIZER_URL ||
  'http://localhost:8000';
const OPTIMIZER_INTERNAL_TOKEN = process.env.OPTIMIZER_INTERNAL_TOKEN || '';
const REQUEST_TIMEOUT_MS = 8_000;

export interface RlMarketCandidate {
  market_id: string;
  market_name: string;
  modal_price_per_kg_inr: number;
  road_distance_km: number;
  road_duration_min: number;
  estimated_transport_cost_inr: number;
  /** Sum of known non-transport costs (loading/unloading, market fees, packaging, etc.). */
  additional_costs_inr?: number;
  /** Expected quantity loss from spoilage/handling, 0-100. */
  spoilage_percent?: number;
  pool_available?: boolean;
  pool_remaining_kg?: number;
  pool_utilization?: number;
  transporter_available?: boolean;
  is_road_accessible?: boolean;
  has_valid_price?: boolean;
}

export interface RlMarketRecommendationRequest {
  request_id?: string;
  farmer_id: string;
  crop: string;
  quantity_kg: number;
  inventory_age_days?: number;
  weather_risk?: number;
  candidates: RlMarketCandidate[];
  /** Defaults to rule_baseline. PPO is experimental and must be explicitly requested. */
  prefer_model?: 'rule_baseline' | 'ppo_market_policy';
}

export interface RlMarketRecommendationResponse {
  request_id: string;
  model_name: string;
  model_version: string;
  model_mode: string;
  dataset_type: string;
  fallback_used: boolean;
  recommended_market_id?: string | null;
  recommended_market_name?: string | null;
  expected_net_realization_inr?: number | null;
  reason: string;
  feasible_market_ids: string[];
  rejected_markets: Array<{ market_id: string; reason: string }>;
  inference_latency_ms: number;
}

export type RlMarketRecommendationResult =
  | { available: true; data: RlMarketRecommendationResponse }
  | { available: false; reason: string };

export class RlMarketRecommendationService {
  static async recommend(
    payload: RlMarketRecommendationRequest
  ): Promise<RlMarketRecommendationResult> {
    if (!OPTIMIZER_INTERNAL_TOKEN) {
      return { available: false, reason: 'OPTIMIZER_INTERNAL_TOKEN is not configured.' };
    }
    if (!payload.candidates.length) {
      return { available: false, reason: 'No market candidates supplied to RL optimizer.' };
    }

    try {
      const response = await fetch(`${OPTIMIZER_BASE_URL.replace(/\/$/, '')}/recommendations/markets`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-Token': OPTIMIZER_INTERNAL_TOKEN,
        },
        body: JSON.stringify({
          ...payload,
          prefer_model: payload.prefer_model || 'rule_baseline',
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!response.ok) {
        return {
          available: false,
          reason: `RL optimizer returned HTTP ${response.status}.`,
        };
      }

      const data = (await response.json()) as RlMarketRecommendationResponse;
      if (!data || typeof data.model_name !== 'string' || typeof data.reason !== 'string') {
        return { available: false, reason: 'RL optimizer returned an invalid response.' };
      }

      return { available: true, data };
    } catch (error: any) {
      return {
        available: false,
        reason: error?.message || 'RL optimizer request failed.',
      };
    }
  }
}
