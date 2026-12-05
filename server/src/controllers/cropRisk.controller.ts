import fs from 'fs';
import path from 'path';
import { Request, Response } from 'express';
import { ApiResponse } from '../utils/apiResponse.js';
import { logger } from '../utils/logger.js';
import { AuthenticatedRequest } from '../middleware/auth.middleware.js';
import { getLocalCropSupplyContext } from '../services/cropRiskLocalData.service.js';

const OPTIMIZER_URL = process.env.OPTIMIZER_URL || 'http://127.0.0.1:8001';
const OPTIMIZER_TIMEOUT_MS = 15000;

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
      seed_inr: Number(((rawBreakdown.seed_inr ?? rawBreakdown.seeds ?? 0) * scale).toFixed(2)),
      fertilizer_inr: Number(((rawBreakdown.fertilizer_inr ?? rawBreakdown.fertilizer ?? 0) * scale).toFixed(2)),
      pesticide_inr: Number(((rawBreakdown.pesticide_inr ?? rawBreakdown.pesticides ?? 0) * scale).toFixed(2)),
      labor_inr: Number(((rawBreakdown.labor_inr ?? rawBreakdown.labour ?? 0) * scale).toFixed(2)),
      irrigation_inr: Number(((rawBreakdown.irrigation_inr ?? rawBreakdown.irrigation ?? 0) * scale).toFixed(2)),
      machinery_inr: Number(((rawBreakdown.machinery_inr ?? rawBreakdown.machinery ?? 0) * scale).toFixed(2)),
      harvesting_inr: Number(((rawBreakdown.harvesting_inr ?? rawBreakdown.harvesting ?? 0) * scale).toFixed(2)),
      transport_inr: Number(((rawBreakdown.transport_inr ?? rawBreakdown.transportation ?? 0) * scale).toFixed(2)),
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

export class CropRiskController {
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

    ApiResponse.success(res, result.data);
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

    ApiResponse.success(res, result.data);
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

    ApiResponse.success(res, result.data);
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
