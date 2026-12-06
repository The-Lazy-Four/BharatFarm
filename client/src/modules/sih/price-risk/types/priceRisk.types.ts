export type Season = 'Kharif' | 'Rabi' | 'Zaid' | 'Perennial';

export interface CultivationCostBreakdownInput {
  seed_inr?: number;
  fertilizer_inr?: number;
  pesticide_inr?: number;
  labor_inr?: number;
  irrigation_inr?: number;
  machinery_inr?: number;
  harvesting_inr?: number;
  transport_inr?: number;
  other_inr?: number;
}

export interface MarketRiskAnalyzeRequest {
  crop: string;
  variety?: string;
  season: Season;
  district: string;
  state?: string;
  latitude: number;
  longitude: number;
  area_acres: number;
  expected_yield_quintals_per_acre: number;
  cultivation_cost_per_acre_inr: number;
  costs_are_per_acre?: boolean;
  cost_breakdown?: CultivationCostBreakdownInput;
  historical_modal_prices?: number[];
  sowing_date?: string;
  expected_harvest_date?: string;
  mandi?: string;
}

export interface GeminiPriceRiskAnalysis {
  crop: string;
  mandi: string;
  risk_score: number | null;
  risk_level: string;
  price_direction: string;
  historical_analysis: { summary: string; measured_facts: string[] };
  recovery_outlook: { status: string; summary: string; horizon: string | null };
  supply_pressure: { status: string; summary: string; crop_area_share_percent: number | null };
  risk_factors: string[];
  positive_indicators: string[];
  recommendation: { decision: string; explanation: string };
  alternative_crop_analysis: { status: string; crops: Array<{ crop: string; reason: string }> };
  confidence_level: string;
  data_limitations: string[];
  analysis_period: string;
  generated_at: string;
  methodology_note: string;
}

export interface ProfitabilityResult {
  expected_gross_revenue_inr: number | null;
  total_cultivation_cost_inr: number;
  expected_net_return_inr: number | null;
  break_even_price_inr_per_quintal: number;
}

export interface MarketRiskMetrics {
  median_modal_price: number | null;
  p10_downside_price: number | null;
  p50_median_price: number | null;
  price_volatility_pct: number | null;
  probability_below_break_even: number | null;
  ci_90_lower: number | null;
  ci_90_upper: number | null;
  harvest_years_observed: number;
  empirical_risk_status: 'COMPUTED' | 'INSUFFICIENT_EVIDENCE' | 'UNAVAILABLE';
}

export interface SupplyAnalysisResult {
  status: 'AVAILABLE' | 'UNAVAILABLE' | 'PRIVACY_GATED';
  district_area_acres?: number | null;
  confirmed_nearby_area_acres?: number | null;
  arrival_pressure_index?: number | null;
  notes?: string[];
}

export interface WeatherExposureResult {
  status: 'AVAILABLE' | 'UNAVAILABLE';
  source?: string;
  period?: string;
  flags?: string[];
  notes?: string[];
}

export interface MarketRiskAnalysisResponse {
  status: string;
  crop: string;
  variety?: string | null;
  season: string;
  district: string;
  area_acres: number;
  expected_yield_quintals: number;
  profitability: ProfitabilityResult;
  market_risk: MarketRiskMetrics;
  supply: SupplyAnalysisResult;
  weather: WeatherExposureResult;
  data_quality: {
    mandi_observations: number;
    harvest_years_observed: number;
    has_apy_data: boolean;
    has_weather_data: boolean;
  };
  model_metadata: {
    model_id: string;
    version: string;
    status: 'BASELINE_ONLY' | 'VALIDATED' | 'EXPERIMENTAL' | 'UNAVAILABLE';
    validation_status: string;
  };
  limitations: string[];
  analysis_timestamp: string;
  field_outlook?: { headline: string; guidance: string };
  gemini_analysis?: GeminiPriceRiskAnalysis;
}

export interface CropCompareItem {
  crop: string;
  rank: number | null;
  status: string;
  profitability: ProfitabilityResult;
  market_risk: MarketRiskMetrics;
  limitations: string[];
}

export interface CropCompareResponse {
  ranked_crops: CropCompareItem[];
  unranked_crops: CropCompareItem[];
  comparison_notes: string[];
}

export interface PriceForecastResponse {
  commodity: string;
  market: string;
  forecast_date: string;
  horizon: number;
  predicted_modal_price: number | null;
  lower_prediction_bound: number | null;
  upper_prediction_bound: number | null;
  baseline_price: number | null;
  status: 'BASELINE_ONLY' | 'ML_VALIDATED' | 'INSUFFICIENT_DATA';
  model_name: string;
  model_version: string;
  validation_metrics?: {
    mae?: number | null;
    rmse?: number | null;
    mase?: number | null;
    folds_evaluated: number;
  } | null;
  data_last_updated?: string | null;
  training_cutoff?: string | null;
  confidence_status: string;
  limitations: string[];
}

export interface DataStatusResponse {
  weather: {
    source: string;
    status: string;
    period: string | null;
    geographic_coverage: string | null;
    retrieval_date: string | null;
    limitations: string | null;
  };
  mandi_prices: {
    source: string;
    status: string;
    retrieval_date: string | null;
    limitations: string | null;
  };
  crop_statistics: {
    source: string;
    status: string;
    limitations: string | null;
  };
}

export interface RegisteredFarm {
  id: string;
  farm_name: string;
  district: string;
  state: string;
  area_acres: number;
  latitude?: number | null;
  longitude?: number | null;
  primary_crops?: string[];
}
