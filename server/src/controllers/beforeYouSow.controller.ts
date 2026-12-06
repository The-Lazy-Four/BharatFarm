import { Request, Response } from 'express';
import { AiClient } from '../utils/aiClient.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { logger } from '../utils/logger.js';

type RiskLevel = 'LOW' | 'MODERATE' | 'HIGH' | 'VERY_HIGH';

interface AssessmentAdvice {
  risk_level: RiskLevel;
  outlook: string;
  key_factors: string[];
  recommendations: string[];
  data_gaps: string[];
}

const allowedRiskLevels = new Set<RiskLevel>(['LOW', 'MODERATE', 'HIGH', 'VERY_HIGH']);

export class BeforeYouSowController {
  assess = async (req: Request, res: Response): Promise<void> => {
    const body = req.body ?? {};
    const crop = String(body.crop ?? '').trim();
    const season = String(body.season ?? '').trim();
    const district = String(body.district ?? '').trim();
    const areaAcres = Number(body.area_acres);
    const yieldPerAcre = Number(body.expected_yield_quintals_per_acre);
    const costPerAcre = Number(body.cultivation_cost_per_acre_inr);
    const marketPrice = body.market_price_inr_per_quintal == null || body.market_price_inr_per_quintal === ''
      ? null
      : Number(body.market_price_inr_per_quintal);

    if (!crop || !season || !district || !Number.isFinite(areaAcres) || !Number.isFinite(yieldPerAcre) || !Number.isFinite(costPerAcre)) {
      ApiResponse.error(res, 'Crop, season, district, area, expected yield and cultivation cost are required.', 'VALIDATION_ERROR', 422);
      return;
    }
    if (areaAcres <= 0 || areaAcres > 10000 || yieldPerAcre <= 0 || yieldPerAcre > 10000 || costPerAcre < 0 || costPerAcre > 10000000) {
      ApiResponse.error(res, 'Please enter realistic positive values for area, yield and cultivation cost.', 'VALIDATION_ERROR', 422);
      return;
    }
    if (marketPrice !== null && (!Number.isFinite(marketPrice) || marketPrice <= 0 || marketPrice > 1000000)) {
      ApiResponse.error(res, 'Market price must be a valid positive amount in ₹ per quintal.', 'VALIDATION_ERROR', 422);
      return;
    }
    if (!AiClient.isConfigured()) {
      ApiResponse.error(res, 'Price risk assessment is temporarily unavailable. Please try again later.', 'ASSESSMENT_UNAVAILABLE', 503);
      return;
    }

    const totalYield = Number((areaAcres * yieldPerAcre).toFixed(2));
    const totalCost = Number((areaAcres * costPerAcre).toFixed(2));
    const breakEven = Number((totalCost / totalYield).toFixed(2));
    const grossRevenue = marketPrice === null ? null : Number((totalYield * marketPrice).toFixed(2));
    const netReturn = grossRevenue === null ? null : Number((grossRevenue - totalCost).toFixed(2));

    const farmerInputs = {
      crop,
      variety: String(body.variety ?? '').trim() || null,
      season,
      district,
      state: String(body.state ?? 'West Bengal').trim(),
      area_acres: areaAcres,
      expected_yield_quintals_per_acre: yieldPerAcre,
      estimated_total_yield_quintals: totalYield,
      cultivation_cost_per_acre_inr: costPerAcre,
      estimated_total_cost_inr: totalCost,
      break_even_price_inr_per_quintal: breakEven,
      farmer_supplied_market_price_inr_per_quintal: marketPrice,
      sowing_window: String(body.sowing_window ?? '').trim() || null,
    };

    const prompt = [
      'You are BharatFarm’s agricultural price-risk assessment assistant for Indian farmers.',
      'Assess only the supplied scenario. Do not invent current mandi prices, historical trends, weather forecasts, government schemes, probabilities, confidence scores, or data sources.',
      'If no market price is supplied, explicitly say that a price-based profitability conclusion cannot be made yet.',
      'Treat the supplied market price as farmer-entered and unverified, not as a live quote.',
      'Use the calculated break-even price and cost/yield figures as provided. Do not change numeric inputs.',
      'Return only a JSON object with keys: risk_level (LOW|MODERATE|HIGH|VERY_HIGH), outlook (one short paragraph), key_factors (2-4 concise strings), recommendations (3-5 practical actions), data_gaps (0-3 strings).',
      'Risk level is a qualitative scenario judgement, not a statistically calibrated probability or validated crop price forecast.',
      'Do not give guaranteed returns. Use cautious, plain language. Avoid generic filler.',
      'Farmer scenario:',
      JSON.stringify(farmerInputs),
    ].join('\n');

    try {
      const raw = await AiClient.chat(
        [{ role: 'user', content: prompt }],
        { maxTokens: 850, timeoutMs: 30000, responseFormat: 'json_object' }
      );
      const parsed = AiClient.parseJsonResponse<Partial<AssessmentAdvice>>(raw);
      const riskLevel = String(parsed.risk_level ?? '').toUpperCase() as RiskLevel;
      if (!allowedRiskLevels.has(riskLevel) || typeof parsed.outlook !== 'string' || !parsed.outlook.trim()) {
        throw new Error('Assessment response did not match the required structure');
      }

      const cleanList = (value: unknown, max: number): string[] =>
        Array.isArray(value)
          ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).slice(0, max).map(item => item.trim())
          : [];

      ApiResponse.success(res, {
        assessment: {
          risk_level: riskLevel,
          outlook: parsed.outlook.trim(),
          key_factors: cleanList(parsed.key_factors, 4),
          recommendations: cleanList(parsed.recommendations, 5),
          data_gaps: cleanList(parsed.data_gaps, 3),
        },
        economics: {
          area_acres: areaAcres,
          total_yield_quintals: totalYield,
          total_cultivation_cost_inr: totalCost,
          break_even_price_inr_per_quintal: breakEven,
          market_price_inr_per_quintal: marketPrice,
          estimated_gross_revenue_inr: grossRevenue,
          estimated_net_return_inr: netReturn,
        },
        scenario: {
          crop,
          variety: farmerInputs.variety,
          season,
          district,
          state: farmerInputs.state,
          assessed_at: new Date().toISOString(),
        },
        assessment_method: 'AI_ASSISTED_SCENARIO_REVIEW',
        limitations: [
          'This is a qualitative scenario assessment, not a validated statistical price forecast.',
          ...(marketPrice === null ? ['No market price was supplied; revenue and net return are not estimated.'] : ['The entered market price is not independently verified and may differ from mandi trade prices.']),
          'Actual prices, yield and costs can change before harvest.',
        ],
      });
    } catch (error: any) {
      logger.error('[BeforeYouSow] Assessment failed', { message: error?.message });
      ApiResponse.error(res, 'We could not complete the assessment right now. Please retry in a moment.', 'ASSESSMENT_FAILED', 503);
    }
  };
}
