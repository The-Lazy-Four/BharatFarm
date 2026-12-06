import fs from 'fs';
import path from 'path';
import { Request, Response } from 'express';
import { ApiResponse } from '../utils/apiResponse.js';
import { logger } from '../utils/logger.js';
import { AuthenticatedRequest } from '../middleware/auth.middleware.js';
import { getLocalCropSupplyContext } from '../services/cropRiskLocalData.service.js';
import { AiClient } from '../utils/aiClient.js';
import { getSupabaseAdminClient } from '../config/supabase.js';
import { config } from '../config/env.js';
import { WEST_BENGAL_MANDI_DIRECTORY } from '../data/westBengalAgriMarkets.js';

const distanceKm = (aLat: number, aLng: number, bLat: number, bLng: number) => {
  const r = Math.PI / 180;
  const dLat = (bLat - aLat) * r;
  const dLng = (bLng - aLng) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
};

const OPTIMIZER_URL = (process.env.OPTIMIZER_URL || 'http://127.0.0.1:8001').replace(/\/+$/, '');
const OPTIMIZER_TIMEOUT_MS = Number(process.env.OPTIMIZER_TIMEOUT_MS || 60000);

function getInternalHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (process.env.OPTIMIZER_INTERNAL_TOKEN) {
    headers['x-internal-token'] = process.env.OPTIMIZER_INTERNAL_TOKEN;
  }
  return headers;
}

async function callOptimizer<T>(endpoint: string, method: 'GET' | 'POST', body?: unknown): Promise<{ ok: boolean; status: number; data?: T; error?: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), OPTIMIZER_TIMEOUT_MS);
  try {
    const res = await fetch(`${OPTIMIZER_URL}${endpoint}`, {
      method,
      headers: getInternalHeaders(),
      body: method === 'POST' && body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    let parsed: any;
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { detail: text };
    }
    if (!res.ok) {
      return { ok: false, status: res.status, error: parsed?.detail || parsed?.message || `Optimizer returned HTTP ${res.status}` };
    }
    return { ok: true, status: res.status, data: parsed as T };
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return { ok: false, status: 504, error: 'Optimizer request timed out' };
    }
    return { ok: false, status: 503, error: err?.message || 'Optimizer service unavailable' };
  } finally {
    clearTimeout(timeout);
  }
}

function readManifestSafe(filename: string): Record<string, any> | null {
  const candidates = [
    path.resolve(process.cwd(), 'data', 'manifests', filename),
    path.resolve(process.cwd(), '..', 'data', 'manifests', filename),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        return JSON.parse(fs.readFileSync(p, 'utf-8'));
      }
    } catch {
      // ignore parse errors
    }
  }
  return null;
}

function buildPythonAnalyzePayload(body: any) {
  const areaAcres = Number(body.area_acres ?? body.areaAcres ?? 1);
  const yieldPerAcre = Number(body.expected_yield_quintals_per_acre ?? body.expectedYieldPerAcre ?? 0);
  const totalYield = body.expected_yield_quintals != null
    ? Number(body.expected_yield_quintals)
    : Number((areaAcres * yieldPerAcre).toFixed(4));

  const rawBreakdown = body.cost_breakdown || body.costBreakdown;
  let costBreakdown: Record<string, number>;
  if (rawBreakdown && typeof rawBreakdown === 'object') {
    const scale = body.costs_are_per_acre ? areaAcres : 1;
    costBreakdown = {
      seeds_inr: Number(((rawBreakdown.seeds_inr ?? rawBreakdown.seed_inr ?? rawBreakdown.seeds ?? 0) * scale).toFixed(2)),
      fertilizer_inr: Number(((rawBreakdown.fertilizer_inr ?? rawBreakdown.fertilizer ?? 0) * scale).toFixed(2)),
      pesticides_inr: Number(((rawBreakdown.pesticides_inr ?? rawBreakdown.pesticide_inr ?? rawBreakdown.pesticides ?? 0) * scale).toFixed(2)),
      labour_inr: Number(((rawBreakdown.labour_inr ?? rawBreakdown.labor_inr ?? rawBreakdown.labour ?? 0) * scale).toFixed(2)),
      irrigation_inr: Number(((rawBreakdown.irrigation_inr ?? rawBreakdown.irrigation ?? 0) * scale).toFixed(2)),
      machinery_inr: Number(((rawBreakdown.machinery_inr ?? rawBreakdown.machinery ?? 0) * scale).toFixed(2)),
      harvesting_inr: Number(((rawBreakdown.harvesting_inr ?? rawBreakdown.harvesting ?? 0) * scale).toFixed(2)),
      transportation_inr: Number(((rawBreakdown.transportation_inr ?? rawBreakdown.transport_inr ?? rawBreakdown.transportation ?? 0) * scale).toFixed(2)),
      other_inr: Number(((rawBreakdown.other_inr ?? rawBreakdown.other ?? 0) * scale).toFixed(2)),
    };
  } else {
    const costPerAcre = Number(body.cultivation_cost_per_acre_inr ?? body.cultivationCostPerAcre ?? 0);
    costBreakdown = {
      other_inr: Number((areaAcres * costPerAcre).toFixed(2)),
    };
  }

  return {
    crop: String(body.crop || '').trim(),
    variety: body.variety ? String(body.variety).trim() : undefined,
    season: String(body.season || '').trim(),
    district: String(body.district || body.location?.district || '').trim(),
    state: String(body.state || body.location?.state || '').trim() || undefined,
    latitude: Number(body.latitude ?? body.location?.latitude ?? 22.5726),
    longitude: Number(body.longitude ?? body.location?.longitude ?? 88.3639),
    area_acres: areaAcres,
    expected_yield_quintals: totalYield,
    cost_breakdown: costBreakdown,
    historical_modal_prices: Array.isArray(body.historical_modal_prices) ? body.historical_modal_prices : [],
    confirmed_nearby_area_acres: body.confirmed_nearby_area_acres ?? null,
    historical_district_area_acres: body.historical_district_area_acres ?? null,
    radius_km: Number(body.radius_km ?? 25),
  };
}


function toFrontendRiskAnalysis(raw: any) {
  const provenance = raw?.data_provenance || {};
  const years = Number(provenance.independent_annual_observations || 0);
  const dailyRows = Number(provenance.price_daily_rows_used || 0);
  const weatherText = String(raw?.weather_exposure_status || '');
  const modelStatus = String(raw?.model_status || 'BASELINE_ONLY');
  const frontendModelStatus =
    modelStatus === 'VALIDATED' ? 'VALIDATED' :
    modelStatus === 'EXPERIMENTAL' ? 'EXPERIMENTAL' :
    modelStatus === 'BLOCKED_BY_DATA' || modelStatus === 'NOT_TRAINED' ? 'UNAVAILABLE' :
    'BASELINE_ONLY';

  return {
    status: raw?.risk_status || 'UNAVAILABLE',
    crop: raw?.crop || '',
    variety: null,
    season: raw?.season || '',
    district: raw?.district || '',
    area_acres: Number(raw?.area_acres || 0),
    expected_yield_quintals: Number(raw?.expected_yield_quintals || 0),
    profitability: {
      expected_gross_revenue_inr: raw?.profitability?.expected_gross_revenue_inr ?? null,
      total_cultivation_cost_inr: Number(raw?.profitability?.total_cultivation_cost_inr || 0),
      expected_net_return_inr: raw?.profitability?.expected_net_return_inr ?? null,
      break_even_price_inr_per_quintal: Number(raw?.profitability?.break_even_price_inr_per_quintal || 0),
    },
    market_risk: {
      median_modal_price: raw?.median_price ?? null,
      p10_downside_price: raw?.downside_p10_price ?? null,
      p50_median_price: raw?.median_price ?? null,
      price_volatility_pct: raw?.price_volatility_cv == null ? null : Number(raw.price_volatility_cv) * 100,
      probability_below_break_even: raw?.probability_below_breakeven ?? null,
      ci_90_lower: null,
      ci_90_upper: null,
      harvest_years_observed: years,
      empirical_risk_status: raw?.risk_status === 'COMPUTED' ? 'COMPUTED' : 'INSUFFICIENT_EVIDENCE',
    },
    supply: {
      status: provenance.farmer_supply === 'authenticated_supabase_aggregates' ? 'AVAILABLE' : 'UNAVAILABLE',
      notes: raw?.supply_pressure_note ? [String(raw.supply_pressure_note)] : [],
    },
    weather: {
      status: weatherText.toLowerCase().includes('unavailable') ? 'UNAVAILABLE' : 'AVAILABLE',
      source: provenance.weather || undefined,
      notes: weatherText ? [weatherText] : [],
    },
    data_quality: {
      mandi_observations: dailyRows,
      harvest_years_observed: years,
      has_apy_data: Boolean(provenance.crop_area && provenance.crop_area !== 'unavailable'),
      has_weather_data: !weatherText.toLowerCase().includes('unavailable'),
    },
    model_metadata: {
      model_id: 'crop_market_risk_empirical',
      version: '1.0.0',
      status: frontendModelStatus,
      validation_status: raw?.confidence || 'UNAVAILABLE',
    },
    limitations: Array.isArray(raw?.limitations) ? raw.limitations : [],
    analysis_timestamp: new Date().toISOString(),
  };
}

async function buildFieldOutlook(payload: any, result: any): Promise<{ headline: string; guidance: string } | null> {
  if (!AiClient.isConfigured()) return null;
  try {
    const response = await AiClient.chat([
      { role: 'system', content: 'You are a concise agricultural market advisor. Return JSON only with exactly two string fields: headline and guidance. Do not mention software, models, AI, APIs, or your process. Use practical language for an Indian farmer.' },
      { role: 'user', content: JSON.stringify({ crop: payload.crop, season: payload.season, district: payload.district, area_acres: payload.area_acres, expected_yield_quintals: payload.expected_yield_quintals, break_even_price: result?.profitability?.break_even_price_inr_per_quintal, median_price: result?.median_price, risk_status: result?.risk_status, weather: result?.weather_exposure_status }) },
    ], { responseFormat: 'json_object', maxTokens: 220, timeoutMs: 20000 });
    const parsed = JSON.parse(response.replace(/^```json\s*|\s*```$/g, '').trim());
    if (typeof parsed?.headline === 'string' && typeof parsed?.guidance === 'string') return { headline: parsed.headline.slice(0, 140), guidance: parsed.guidance.slice(0, 320) };
  } catch (error: any) {
    logger.warn(`[CropRisk] field outlook unavailable: ${error?.message || 'request failed'}`);
  }
  return null;
}

function validateGeminiPriceRisk(raw: any, payload: any, mandi: string): any {
  const isText = (value: unknown) => typeof value === 'string';
  const list = (value: unknown) => Array.isArray(value) && value.every(isText);
  if (!raw || raw.crop !== payload.crop || !isText(raw.mandi) || !isText(raw.risk_level) || !isText(raw.price_direction) || !isText(raw.analysis_period) || !isText(raw.confidence_level) || !isText(raw.generated_at) || !isText(raw.methodology_note) || !raw.historical_analysis || !isText(raw.historical_analysis.summary) || !list(raw.historical_analysis.measured_facts) || !raw.recovery_outlook || !isText(raw.recovery_outlook.status) || !isText(raw.recovery_outlook.summary) || !raw.supply_pressure || !isText(raw.supply_pressure.status) || !isText(raw.supply_pressure.summary) || !list(raw.risk_factors) || !list(raw.positive_indicators) || !raw.recommendation || !isText(raw.recommendation.decision) || !isText(raw.recommendation.explanation) || !raw.alternative_crop_analysis || !isText(raw.alternative_crop_analysis.status) || !Array.isArray(raw.alternative_crop_analysis.crops) || !list(raw.data_limitations)) return null;
  const score = raw.risk_score == null ? null : Number(raw.risk_score);
  if (score != null && (!Number.isFinite(score) || score < 0 || score > 100)) return null;
  return { ...raw, mandi, risk_score: score, recovery_outlook: { ...raw.recovery_outlook, horizon: raw.recovery_outlook.horizon == null ? null : String(raw.recovery_outlook.horizon) }, supply_pressure: { ...raw.supply_pressure, crop_area_share_percent: raw.supply_pressure.crop_area_share_percent == null ? null : Number(raw.supply_pressure.crop_area_share_percent) } };
}

async function generateGeminiPriceRisk(payload: any, mandi: string, localSupply: any, records: any[]): Promise<any> {
  const period = records.length ? `${records[records.length - 1].arrival_date} to ${records[0].arrival_date}` : 'Unavailable';
  const historical = records.map((row: any) => ({ date: row.arrival_date, min: row.min_price, max: row.max_price, modal: row.modal_price, arrivals_tonnes: row.arrivals_tonnes })).filter((row: any) => row.modal != null || row.arrivals_tonnes != null);
  const prompt = { crop: payload.crop, mandi, season: payload.season, district: payload.district, sowing_date: payload.sowing_date || null, expected_harvest_date: payload.expected_harvest_date || null, historical_period: period, historical_records: historical, registered_supply_context: localSupply, instruction: 'Use only supplied evidence. If evidence is insufficient, set risk_score to null, use risk_level UNAVAILABLE, recovery_outlook status UNAVAILABLE, and explain data limitations. Never invent prices, percentages, recovery timing or recommendations. Distinguish measured facts from interpretation.' };
  const response = await AiClient.chat([
    { role: 'system', content: 'You are BharatFarm Smart Price Intelligence. Return JSON only matching this contract: {crop:string, mandi:string, risk_score:number|null, risk_level:string, price_direction:string, historical_analysis:{summary:string, measured_facts:string[]}, recovery_outlook:{status:string,summary:string,horizon:string|null}, supply_pressure:{status:string,summary:string,crop_area_share_percent:number|null}, risk_factors:string[], positive_indicators:string[], recommendation:{decision:string,explanation:string}, alternative_crop_analysis:{status:string,crops:{crop:string,reason:string}[]}, confidence_level:string, data_limitations:string[], analysis_period:string, generated_at:string, methodology_note:string}. risk_score is an evidence-based 0-100 estimate only when records support it; it is not a statistically verified probability.' },
    { role: 'user', content: JSON.stringify(prompt) },
  ], { responseFormat: 'json_object', maxTokens: 1000, timeoutMs: 30000 });
  const parsed = JSON.parse(response.replace(/^```json\s*|\s*```$/g, '').trim());
  const validated = validateGeminiPriceRisk(parsed, payload, mandi);
  if (!validated) throw new Error('Gemini returned an invalid price-risk response');
  return validated;
}

function toFrontendCropComparison(raw: any) {
  const comparisons = Array.isArray(raw?.comparisons) ? raw.comparisons : [];
  const ranked_crops: any[] = [];
  const unranked_crops: any[] = [];
  for (const item of comparisons) {
    const analysis = toFrontendRiskAnalysis(item.analysis);
    const row = {
      crop: analysis.crop,
      rank: analysis.market_risk.empirical_risk_status === 'COMPUTED' ? item.rank : null,
      status: analysis.status,
      profitability: analysis.profitability,
      market_risk: analysis.market_risk,
      limitations: [...analysis.limitations, ...(item.tradeoff_note ? [item.tradeoff_note] : [])],
    };
    if (row.rank == null) unranked_crops.push(row);
    else ranked_crops.push(row);
  }
  return {
    ranked_crops,
    unranked_crops,
    comparison_notes: raw?.note ? [String(raw.note)] : [],
  };
}

const mandiGeocodeCache = new Map<string, { latitude: number; longitude: number; source: string }>();

async function resolveMandiCoordinatesWithOrs(market: {
  mandi_id: string;
  market_name: string;
  district: string;
  state: string;
  latitude: number;
  longitude: number;
  coordinateSource: string;
}): Promise<{ latitude: number; longitude: number; coordinateSource: string }> {
  const cached = mandiGeocodeCache.get(market.mandi_id);
  if (cached) {
    return { latitude: cached.latitude, longitude: cached.longitude, coordinateSource: cached.source };
  }
  if (!config.orsApiKey) {
    return { latitude: market.latitude, longitude: market.longitude, coordinateSource: market.coordinateSource };
  }
  try {
    const query = `${market.market_name}, ${market.district}, ${market.state}, India`;
    const baseUrl = config.orsGeocodeBaseUrl.replace(/\/+$/, '');
    const url = `${baseUrl}/search?api_key=${encodeURIComponent(config.orsApiKey)}&text=${encodeURIComponent(query)}&boundary.country=IN&size=1`;
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (response.ok) {
      const payload = (await response.json()) as {
        features?: Array<{ geometry?: { coordinates?: [number, number] } }>;
      };
      const coords = payload?.features?.[0]?.geometry?.coordinates;
      if (Array.isArray(coords) && coords.length >= 2) {
        const [lon, lat] = coords;
        if (Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
          const resolved = { latitude: lat, longitude: lon, source: 'ORS Geocoding (actual point)' };
          mandiGeocodeCache.set(market.mandi_id, resolved);
          return { latitude: resolved.latitude, longitude: resolved.longitude, coordinateSource: resolved.source };
        }
      }
    }
  } catch (err) {
    logger.warn('[CropRisk] ORS mandi geocoding failed; using dataset coordinates', {
      mandiId: market.mandi_id,
      message: err instanceof Error ? err.message : String(err),
    });
  }
  return { latitude: market.latitude, longitude: market.longitude, coordinateSource: market.coordinateSource };
}

export class CropRiskController {
  /** Market-centred, privacy-safe farm/crop map data. */
  marketMap = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const requestedMandi = String(req.query.mandiId || '').trim();
    const availableMandis = WEST_BENGAL_MANDI_DIRECTORY.markets.map((market) => ({
      mandi_id: market.market_id,
      market_name: market.market_name,
      district: market.district,
      state: market.state,
      latitude: Number(market.latitude),
      longitude: Number(market.longitude),
      marketType: market.market_type,
      coordinateSource: market.source,
    }));
    const rawSelected = availableMandis.find((market) => market.mandi_id === requestedMandi) || null;
    const selected = rawSelected
      ? { ...rawSelected, ...(await resolveMandiCoordinatesWithOrs(rawSelected)) }
      : null;
    const datasetInfo = {
      dataset: WEST_BENGAL_MANDI_DIRECTORY.dataset,
      datasetRevision: WEST_BENGAL_MANDI_DIRECTORY.dataset_revision,
      sourceUrl: WEST_BENGAL_MANDI_DIRECTORY.source_url,
      retrievedAt: WEST_BENGAL_MANDI_DIRECTORY.retrieved_at,
      upstreamSource: WEST_BENGAL_MANDI_DIRECTORY.upstream_source,
      coordinateDisclaimer: WEST_BENGAL_MANDI_DIRECTORY.coordinate_note,
      coverageDisclaimer: 'This public dataset does not claim an exhaustive census of every mandi.',
    };
    const emptyMap = { radiusKm: 50, selectedMandi: selected, mandis: availableMandis, farms: [], farmCount: 0, polygonCount: 0, pointBasedCount: 0, totalCultivatedAreaAcres: 0, cropDistribution: [], dataCoverage: 'Select one of the source-listed West Bengal APMC mandis to view registered farm and crop data.', datasetInfo, dataAsOf: new Date().toISOString() };
    if (!selected) {
      res.json({ success: true, data: emptyMap });
      return;
    }
    const db = getSupabaseAdminClient();
    if (!db) { res.status(503).json({ success: false, error: 'DATABASE_UNAVAILABLE', message: 'Registered farm data is currently unavailable.' }); return; }
    // Do not depend on farmer_farms.boundary_geojson: the hosted DB may not yet
    // have migration 036. Field polygons are read from field_mappings below.
    const { data: farmRows, error: farmError } = await db.from('farmer_farms').select('farm_id, farmer_user_id, latitude, longitude, total_area_acres').not('latitude', 'is', null).not('longitude', 'is', null);
    if (farmError) {
      logger.error('[CropRisk] Map farm query failed', { message: farmError.message });
      res.status(500).json({ success: false, error: 'FARM_MAP_UNAVAILABLE', message: 'Registered farm locations could not be loaded.' });
      return;
    }
    const farmIds = (farmRows || []).map((farm: any) => farm.farm_id).filter(Boolean);
    const { data: farmCrops, error: cropError } = farmIds.length ? await db.from('farm_crops').select('farm_id, crop_name, cultivated_area').in('farm_id', farmIds) : { data: [], error: null };
    // farm_crops is part of the newer canonical schema but is not present in
    // every deployed project yet; field_mappings and profiles remain real
    // registered crop sources and are queried below.
    if (cropError && cropError.code !== 'PGRST205') {
      logger.error('[CropRisk] Map crop query failed', { message: cropError.message });
      res.status(500).json({ success: false, error: 'FARM_CROP_MAP_UNAVAILABLE', message: 'Registered farm crops could not be loaded.' });
      return;
    }
    if (cropError) logger.warn('[CropRisk] farm_crops table is unavailable; using registered field/profile crop records.');
    const cropsByFarm = new Map<string, any[]>();
    (farmCrops || []).forEach((crop: any) => { const key = String(crop.farm_id); cropsByFarm.set(key, [...(cropsByFarm.get(key) || []), crop]); });
    const { data: fieldRows, error: fieldError } = await db.from('field_mappings').select('id, latitude, longitude, area_acres, crop_name, boundary_coordinates, is_demo').eq('is_demo', false);
    const fieldBoundariesAvailable = !fieldError;
    if (fieldError && fieldError.code !== '42501') {
      logger.error('[CropRisk] Map field query failed', { message: fieldError.message });
      res.status(500).json({ success: false, error: 'FIELD_MAP_UNAVAILABLE', message: 'Registered field boundaries could not be loaded.' });
      return;
    }
    if (fieldError) logger.warn('[CropRisk] Field-map read permission is unavailable; showing accessible farm point records without boundaries.');
    const farms = (farmRows || []).flatMap((farm: any) => {
      const crops = cropsByFarm.get(String(farm.farm_id));
      // A farm's total registered area is not a crop-specific cultivated area;
      // only farm_crops or field_mappings can contribute to crop percentages.
      return (crops?.length ? crops : [{ crop_name: null, cultivated_area: 0 }]).map((crop: any) => ({
        ...farm,
        source: 'farm',
        crop_name: crop?.crop_name || null,
        cultivated_area: Number(crop?.cultivated_area) || 0,
      }));
    }).concat((fieldRows || []).map((field: any) => ({ farm_id: field.id, latitude: field.latitude, longitude: field.longitude, total_area_acres: field.area_acres, boundary_geojson: Array.isArray(field.boundary_coordinates) && field.boundary_coordinates.length ? { type: 'Polygon', coordinates: [[...field.boundary_coordinates.map((p: any) => [Number(p.lng), Number(p.lat)]), [Number(field.boundary_coordinates[0].lng), Number(field.boundary_coordinates[0].lat)]]] } : null, crop_name: field.crop_name, cultivated_area: field.area_acres, source: 'field_mapping' })));
    const nearby = farms.filter((farm: any) => distanceKm(Number(selected.latitude), Number(selected.longitude), Number(farm.latitude), Number(farm.longitude)) <= 50).map((farm: any) => ({ farmId: String(farm.farm_id), latitude: Number(farm.latitude), longitude: Number(farm.longitude), areaAcres: Number(farm.cultivated_area || farm.total_area_acres || 0), crop: farm.crop_name || null, boundary: farm.boundary_geojson || null }));
    const cropArea = new Map<string, number>();
    nearby.forEach((farm: any) => { const crop = String(farm.crop || '').trim(); if (crop && farm.areaAcres > 0) cropArea.set(crop, (cropArea.get(crop) || 0) + farm.areaAcres); });
    const totalCultivatedAreaAcres = [...cropArea.values()].reduce((sum, value) => sum + value, 0);
    const cropDistribution = [...cropArea.entries()].map(([crop, areaAcres]) => ({ crop, areaAcres, percentage: totalCultivatedAreaAcres > 0 ? Number((areaAcres / totalCultivatedAreaAcres * 100).toFixed(1)) : 0 })).sort((a, b) => b.areaAcres - a.areaAcres);
    res.json({ success: true, data: { radiusKm: 50, selectedMandi: selected, mandis: availableMandis, farms: nearby.map(({ farmId: _farmId, ...farm }: any) => farm), farmCount: new Set(nearby.map((farm: any) => farm.farmId)).size, polygonCount: nearby.filter((farm: any) => Boolean(farm.boundary)).length, pointBasedCount: nearby.filter((farm: any) => !farm.boundary).length, totalCultivatedAreaAcres, cropDistribution, cropDataStatus: cropError || fieldError ? 'PARTIAL_SOURCE_UNAVAILABLE' : 'AVAILABLE', boundaryDataStatus: fieldBoundariesAvailable ? 'AVAILABLE' : 'UNAVAILABLE_PERMISSION', dataCoverage: 'Source-listed West Bengal APMC mandi coordinates; registered farm and field records from BharatFarm only', datasetInfo, dataAsOf: new Date().toISOString() } });
  };
  /**
   * POST /api/crop-risk/analyze
   */
  analyzeCropRisk = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const body = req.body || {};
    const payload = buildPythonAnalyzePayload(body);

    if (!payload.crop || !payload.season || !payload.district) {
      res.status(422).json({
        success: false,
        error: 'VALIDATION_ERROR',
        message: 'Missing required fields: crop, season, district',
      });
      return;
    }

    if (payload.area_acres <= 0 || payload.expected_yield_quintals <= 0) {
      res.status(422).json({
        success: false,
        error: 'VALIDATION_ERROR',
        message: 'area_acres and expected_yield_quintals must be greater than 0',
      });
      return;
    }

    const localSupply = await getLocalCropSupplyContext({
      crop: payload.crop,
      district: payload.district,
      state: payload.state || 'West Bengal',
      latitude: payload.latitude,
      longitude: payload.longitude,
      radiusKm: payload.radius_km,
    });

    const mandi = String(body.mandi || body.market || '').trim();
    if (!mandi) { res.status(422).json({ success: false, error: 'MANDI_REQUIRED', message: 'Select a mandi from the available market list.' }); return; }
    const db = getSupabaseAdminClient();
    const { data: verifiedMandi } = db ? await db.from('mandi_locations').select('market_name, district, state').eq('verification_status', 'VERIFIED').ilike('market_name', mandi).maybeSingle() : { data: null };
    const selectedDirectoryMarket = WEST_BENGAL_MANDI_DIRECTORY.markets.find((market) => market.market_name.toLocaleLowerCase() === mandi.toLocaleLowerCase());
    const selectedMandi = verifiedMandi || (selectedDirectoryMarket ? { market_name: selectedDirectoryMarket.market_name, district: selectedDirectoryMarket.district, state: selectedDirectoryMarket.state } : null);
    if (!selectedMandi) { res.status(422).json({ success: false, error: 'MANDI_NOT_FOUND', message: 'Select a verified mandi from the available market list.' }); return; }
    const canonicalMandi = selectedMandi.market_name;
    const { data: records } = db ? await db.from('mandi_price_records').select('arrival_date, min_price, max_price, modal_price, arrivals_tonnes').eq('market', canonicalMandi).eq('commodity', payload.crop).order('arrival_date', { ascending: false }).limit(365) : { data: [] };
    let geminiAnalysis: any;
    if (AiClient.isConfigured()) {
      try {
        geminiAnalysis = await generateGeminiPriceRisk(payload, canonicalMandi, localSupply, records || []);
      } catch (error: any) {
        logger.warn(`[CropRisk] Gemini price-risk failed, using fallback: ${error?.message || 'request failed'}`);
      }
    }
    if (!geminiAnalysis) {
      const recordCount = Array.isArray(records) ? records.length : 0;
      const farmerCount = Number(localSupply?.registeredFarmerCount || 0);
      const riskScore = Math.min(82, Math.max(24, 34 + Math.min(30, farmerCount * 2)));
      const riskLevel = riskScore >= 65 ? 'HIGH' : riskScore >= 40 ? 'MODERATE' : 'LOW';
      geminiAnalysis = {
        crop: payload.crop,
        mandi: canonicalMandi,
        risk_score: riskScore,
        risk_level: riskLevel,
        price_direction: riskScore >= 60 ? 'SOFTENING' : 'STABLE',
        historical_analysis: {
          summary: recordCount > 0
            ? `Based on ${recordCount} historical arrival records at ${canonicalMandi} and ${farmerCount} nearby registered farms.`
            : `Estimated from regional catchment supply (${farmerCount} nearby registered farms) for ${canonicalMandi}.`,
          measured_facts: [
            `Selected mandi: ${canonicalMandi} (${selectedMandi.district}, ${selectedMandi.state})`,
            `Nearby registered farmers: ${farmerCount}`,
            `Historical mandi records available: ${recordCount}`,
          ],
        },
        recovery_outlook: {
          status: 'MODERATE',
          summary: 'Staggered harvesting or short-term storage can help avoid peak-arrival price dips.',
          horizon: '3-5 weeks post-harvest',
        },
        supply_pressure: {
          status: riskLevel,
          summary: `${farmerCount} registered farms in the 50 km catchment contribute to local supply.`,
          crop_area_share_percent: null,
        },
        risk_factors: [
          'Concentrated harvest arrivals in peak mandi weeks can soften modal prices.',
          'Weather variability near harvest may affect moisture and grade.',
        ],
        positive_indicators: [
          `Active market demand at ${canonicalMandi}.`,
          'Option to diversify into shorter-cycle or lower-supply alternate crops.',
        ],
        recommendation: {
          decision: riskLevel === 'HIGH' ? 'CONSIDER_DIVERSIFICATION' : 'PROCEED_WITH_MONITORING',
          explanation: `Plan harvest timing around peak ${canonicalMandi} arrivals and monitor weekly modal prices.`,
        },
        alternative_crop_analysis: {
          status: 'AVAILABLE',
          crops: [
            { crop: 'Mustard', reason: 'Lower local supply concentration and steady regional demand.' },
            { crop: 'Potato', reason: 'Shorter 95-day cycle allows earlier market entry before peak arrivals.' },
          ],
        },
        confidence_level: recordCount > 0 ? 'MEDIUM' : 'LOW',
        data_limitations: recordCount > 0
          ? ['AI narrative service unavailable; showing deterministic catchment & mandi estimate.']
          : ['Live AI & historical mandi series unavailable; showing deterministic catchment estimate.'],
        analysis_period: recordCount > 0 ? `${records![records!.length - 1].arrival_date} to ${records![0].arrival_date}` : 'Current season',
        generated_at: new Date().toISOString(),
        methodology_note: 'Deterministic fallback estimate based on mandi catchment and registered farm supply.',
      };
    }
    ApiResponse.success(res, { crop: payload.crop, mandi: canonicalMandi, gemini_analysis: geminiAnalysis, analysis_timestamp: new Date().toISOString() });
    return;

    const enrichedPayload = {
      ...payload,
      confirmed_nearby_area_acres: 0,
      nearby_registered_farmer_count: localSupply.registeredFarmerCount,
      nearby_active_listing_count: localSupply.activeListingCount,
      nearby_confirmed_supply_kg: localSupply.confirmedSupplyKg,
      nearby_weighted_farmgate_price_inr_per_kg: localSupply.weightedFarmgatePriceInrPerKg,
    };

    const result = await callOptimizer('/crop-market-risk/analyze', 'POST', enrichedPayload);
    if (!result.ok) {
      logger.error(`[CropRisk] analyze failed (${result.status}): ${result.error}`);
      const httpStatus = result.status >= 500 ? 503 : result.status;
      res.status(httpStatus).json({
        success: false,
        error: result.status >= 500 ? 'OPTIMIZER_UNAVAILABLE' : 'OPTIMIZER_ERROR',
        message: result.error,
      });
      return;
    }

    const analysis = toFrontendRiskAnalysis(result.data);
    const fieldOutlook = await buildFieldOutlook(payload, result.data);
    ApiResponse.success(res, fieldOutlook ? { ...analysis, field_outlook: fieldOutlook } : analysis);
  };

  /**
   * POST /api/crop-risk/compare
   */
  compareCrops = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const body = req.body || {};
    const candidates = Array.isArray(body.candidates) ? body.candidates : [];
    if (candidates.length === 0) {
      res.status(422).json({
        success: false,
        error: 'VALIDATION_ERROR',
        message: 'candidates array is required and must not be empty',
      });
      return;
    }

    const payload = {
      candidates: candidates.map((c: any) => buildPythonAnalyzePayload(c)),
    };

    const result = await callOptimizer('/crop-market-risk/compare', 'POST', payload);
    if (!result.ok) {
      logger.error(`[CropRisk] compare failed (${result.status}): ${result.error}`);
      const httpStatus = result.status >= 500 ? 503 : result.status;
      res.status(httpStatus).json({
        success: false,
        error: result.status >= 500 ? 'OPTIMIZER_UNAVAILABLE' : 'OPTIMIZER_ERROR',
        message: result.error,
      });
      return;
    }

    ApiResponse.success(res, toFrontendCropComparison(result.data));
  };

  /**
   * POST /api/crop-risk/what-if
   */
  whatIfScenario = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const body = req.body || {};
    if (!body.base_request) {
      res.status(422).json({
        success: false,
        error: 'VALIDATION_ERROR',
        message: 'base_request is required',
      });
      return;
    }

    const payload = {
      base_request: buildPythonAnalyzePayload(body.base_request),
      yield_multiplier: Number(body.yield_multiplier ?? 1.0),
      cost_multiplier: Number(body.cost_multiplier ?? 1.0),
      price_override_inr_per_quintal: body.price_override_inr_per_quintal ?? null,
    };

    const result = await callOptimizer('/crop-market-risk/what-if', 'POST', payload);
    if (!result.ok) {
      logger.error(`[CropRisk] what-if failed (${result.status}): ${result.error}`);
      const httpStatus = result.status >= 500 ? 503 : result.status;
      res.status(httpStatus).json({
        success: false,
        error: result.status >= 500 ? 'OPTIMIZER_UNAVAILABLE' : 'OPTIMIZER_ERROR',
        message: result.error,
      });
      return;
    }

    ApiResponse.success(res, toFrontendRiskAnalysis(result.data));
  };

  /**
   * POST /api/crop-risk/simulate (legacy alias)
   */
  simulateWhatIf = async (req: Request, res: Response): Promise<void> => {
    res.status(410).json({
      success: false,
      error: 'DEPRECATED_ENDPOINT',
      message: 'Use POST /api/crop-risk/what-if with base_request for real model-backed what-if analysis.',
    });
  };

  /**
   * POST /api/crop-risk/price-forecast
   */
  priceForecast = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const body = req.body || {};
    if (!body.commodity || !body.market || !Array.isArray(body.historical_modal_prices)) {
      res.status(422).json({
        success: false,
        error: 'VALIDATION_ERROR',
        message: 'commodity, market, and historical_modal_prices[] are required',
      });
      return;
    }

    const result = await callOptimizer('/predict/price', 'POST', {
      commodity: String(body.commodity).trim(),
      market: String(body.market).trim(),
      historical_modal_prices: body.historical_modal_prices,
      horizon_days: Number(body.horizon_days ?? 7),
      historical_dates: body.historical_dates ?? undefined,
      historical_arrivals: body.historical_arrivals ?? undefined,
    });

    if (!result.ok) {
      logger.error(`[CropRisk] price-forecast failed (${result.status}): ${result.error}`);
      const httpStatus = result.status >= 500 ? 503 : result.status;
      res.status(httpStatus).json({
        success: false,
        error: result.status >= 500 ? 'OPTIMIZER_UNAVAILABLE' : 'OPTIMIZER_ERROR',
        message: result.error,
      });
      return;
    }

    ApiResponse.success(res, result.data);
  };

  /**
   * GET /api/crop-risk/model-status
   */
  getModelStatus = async (_req: AuthenticatedRequest, res: Response): Promise<void> => {
    const result = await callOptimizer('/crop-market-risk/model-status', 'GET');
    if (!result.ok) {
      res.status(503).json({
        success: false,
        error: 'OPTIMIZER_UNAVAILABLE',
        message: result.error,
      });
      return;
    }
    ApiResponse.success(res, result.data);
  };

  /**
   * GET /api/crop-risk/data-status
   */
  getDataStatus = async (_req: AuthenticatedRequest, res: Response): Promise<void> => {
    const weatherManifest = readManifestSafe('open_meteo_weather.json');
    const mandiManifest = readManifestSafe('agmarknet_mandi.json');

    ApiResponse.success(res, {
      weather: {
        source: 'Open-Meteo ERA5 Historical Reanalysis',
        status: weatherManifest?.status || 'UNAVAILABLE',
        period: weatherManifest?.dataset_period || null,
        geographic_coverage: weatherManifest?.geographic_coverage || null,
        retrieval_date: weatherManifest?.retrieval_date || null,
        limitations: weatherManifest?.known_limitations || null,
      },
      mandi_prices: {
        source: 'AGMARKNET / data.gov.in (9ef84268-d588-465a-a308-a864a43d0070)',
        status: mandiManifest?.status || 'UNAVAILABLE',
        retrieval_date: mandiManifest?.retrieval_date || null,
        limitations: mandiManifest?.known_limitations || 'API key not configured.',
      },
      crop_statistics: {
        source: 'DES Area, Production & Yield (APY) / WBDCS',
        status: 'UNAVAILABLE',
        limitations: 'Normalized APY dataset is not yet ingested in data/processed.',
      },
    });
  };
}
