import { Request, Response } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { config } from '../config/env.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { logger } from '../utils/logger.js';
import { SmartMandiMatchingService } from '../services/smartMandiMatching.service.js';
import { SmartMandiAiService } from '../services/smartMandiAi.service.js';
import { MandiPriceService } from '../services/mandiPrice.service.js';
import { NetProfitService } from '../services/netProfit.service.js';
import { AuthenticatedRequest } from '../middleware/auth.middleware.js';
import { getSupabaseAdminClient } from '../config/supabase.js';
import { OptimizerClientService } from '../services/logistics/optimizerClient.service.js';

export class SmartMandiController {
  getLivePrices = async (req: Request, res: Response): Promise<void> => {
    try {
      const snapshot = await MandiPriceService.getWestBengalPrices(req.query.refresh === 'true');
      ApiResponse.success(res, snapshot, 'West Bengal mandi prices retrieved');
    } catch (err: any) {
      logger.error('[SmartMandiController] live price fetch failed', { message: err?.message });
      ApiResponse.error(res, 'Unable to retrieve official mandi prices. Please try again.', 'MANDI_DATA_UNAVAILABLE', 503);
    }
  };

  syncLivePrices = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    if (!req.user || req.user.role !== 'admin') {
      ApiResponse.error(res, 'Administrator role required to trigger mandi price sync', 'FORBIDDEN', 403);
      return;
    }
    const result = await MandiPriceService.runScheduledSync();
    ApiResponse.success(res, result, 'Mandi price sync executed');
  };

  syncLivePricesCron = async (req: Request, res: Response): Promise<void> => {
    const expectedSecret = config.mandiSyncCronSecret;
    const providedSecret = req.header('x-cron-secret') || '';

    if (!expectedSecret) {
      ApiResponse.error(res, 'Mandi sync cron secret is not configured on the server', 'CRON_NOT_CONFIGURED', 503);
      return;
    }

    const expected = Buffer.from(expectedSecret);
    const provided = Buffer.from(providedSecret);
    if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
      ApiResponse.error(res, 'Invalid cron credentials', 'UNAUTHORIZED', 401);
      return;
    }

    const result = await MandiPriceService.runScheduledSync();
    if (result.status !== 'SUCCESS') {
      ApiResponse.error(res, 'Scheduled mandi price sync did not complete successfully', 'MANDI_SYNC_FAILED', 503, result);
      return;
    }
    ApiResponse.success(res, result, 'AGMARKNET records synced to Supabase');
  };

  getModelStatus = async (_req: Request, res: Response): Promise<void> => {
    const status = await OptimizerClientService.getModelStatus();
    ApiResponse.success(res, status, 'Model readiness status retrieved');
  };

  predictPrice = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const { commodity, market, historical_modal_prices, horizon_days } = req.body ?? {};
    if (!commodity || !market || !Array.isArray(historical_modal_prices)) {
      ApiResponse.error(res, 'commodity, market, and historical_modal_prices[] are required', 'VALIDATION_ERROR', 400);
      return;
    }
    const prediction = await OptimizerClientService.predictPrice({
      commodity: String(commodity),
      market: String(market),
      historical_modal_prices: historical_modal_prices.map(Number),
      horizon_days: horizon_days ? Number(horizon_days) : 1,
    });
    ApiResponse.success(res, prediction, 'Price prediction evaluated');
  };

  compareNetProfit = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    try {
      const authenticatedUserId = req.user?.id;
      if (!authenticatedUserId) {
        ApiResponse.error(res, 'Authentication required', 'UNAUTHORIZED', 401);
        return;
      }

      const {
        commodity,
        variety,
        grade,
        quantityValue,
        quantityUnit = 'quintal',
        individualQuote,
        pooledQuote,
        poolMembers,
        lossEstimate,
        costs,
        buyerOrders
      } = req.body ?? {};

      if (!commodity || typeof commodity !== 'string' || !commodity.trim()) {
        ApiResponse.error(res, 'commodity is required', 'VALIDATION_ERROR', 400);
        return;
      }
      const qty = Number(quantityValue);
      if (!Number.isFinite(qty) || qty <= 0) {
        ApiResponse.error(res, 'quantityValue must be a positive number', 'VALIDATION_ERROR', 400);
        return;
      }
      if (quantityUnit !== 'quintal' && quantityUnit !== 'kg') {
        ApiResponse.error(res, 'quantityUnit must be "quintal" or "kg"', 'VALIDATION_ERROR', 400);
        return;
      }

      const snapshot = await MandiPriceService.getWestBengalPrices(false);
      const result = NetProfitService.compareMarkets({
        farmerId: authenticatedUserId,
        commodity: commodity.trim(),
        variety,
        grade,
        quantityValue: qty,
        quantityUnit,
        mandiPrices: snapshot.records,
        buyerOrders,
        individualQuote,
        pooledQuote,
        poolMembers,
        lossEstimate,
        costs,
      });

      let auditStatus: 'PERSISTED' | 'NOT_PERSISTED' = 'NOT_PERSISTED';
      let auditWarning: string | undefined;
      const supabase = getSupabaseAdminClient();
      if (supabase) {
        const { error: logErr } = await supabase.from('decision_logs').insert({
          farmer_user_id: authenticatedUserId,
          input_snapshot: {
            commodity: commodity.trim(),
            variety: variety ?? null,
            grade: grade ?? null,
            quantityValue: qty,
            quantityUnit,
            costs: costs ?? null,
            lossEstimate: lossEstimate ?? null,
          },
          eligible_markets: result.individualResults,
          estimated_net_return_inr: result.recommendedMarket?.netReturnInr ?? null,
          estimated_transport_cost_inr: result.recommendedMarket?.costBreakdown.transportShareInr ?? null,
          data_freshness: {
            apiStatus: snapshot.apiStatus,
            fetchedAt: snapshot.fetchedAt,
            latestArrivalDate: snapshot.latestArrivalDate,
            isStale: snapshot.isStale,
          },
          optimizer_version: result.calculationVersion,
          user_action: 'CALCULATED',
        });
        if (logErr) {
          logger.error('[SmartMandiController] decision_logs insert failed', { message: logErr.message });
          auditWarning = 'Calculation succeeded, but decision log could not be saved.';
        } else {
          auditStatus = 'PERSISTED';
        }
      } else {
        auditWarning = 'Database persistence is not configured; calculation is provisional.';
      }

      ApiResponse.success(
        res,
        {
          ...result,
          auditStatus,
          ...(auditWarning ? { auditWarning } : {}),
        },
        'Net profit comparison calculated'
      );
    } catch (err: any) {
      logger.error('[SmartMandiController] compareNetProfit error:', { message: err?.message });
      ApiResponse.error(res, err?.message || 'Unable to compare net profit', 'NET_PROFIT_ERROR', 400);
    }
  };

  /**
   * POST /api/smart-mandi/requirements
   * Buyer posts a requirement. Matching engine automatically searches nearby farmers
   * and creates a consolidated Supply Pool & Smart Collection Plan.
   */
  createRequirement = async (req: Request, res: Response): Promise<void> => {
    try {
      const {
        buyerId = 'buyer_haldia_demo',
        buyerName = 'Haldia Agro Foods Ltd.',
        buyerPhone = '+91 98765 43210',
        crop,
        requiredQuantityKg,
        expectedPricePerKg,
        location,
        searchRadiusKm = 10,
        requiredBy,
        notes
      } = req.body;

      if (!crop || !requiredQuantityKg || !expectedPricePerKg || !location?.district || !location?.state) {
        ApiResponse.error(res, 'Missing required fields: crop, requiredQuantityKg, expectedPricePerKg, location.district, location.state', 'VALIDATION_ERROR', 400);
        return;
      }

      if (requiredQuantityKg <= 0 || expectedPricePerKg <= 0) {
        ApiResponse.error(res, 'Quantity and price must be positive numbers', 'VALIDATION_ERROR', 400);
        return;
      }

      const { requirement, pool, collectionPlan } = await SmartMandiMatchingService.createRequirement({
        buyerId,
        buyerName,
        buyerPhone,
        crop: crop.trim(),
        requiredQuantityKg: Number(requiredQuantityKg),
        expectedPricePerKg: Number(expectedPricePerKg),
        location: {
          district: location.district.trim(),
          village: location.village?.trim() || location.district.trim(),
          postOffice: location.postOffice?.trim() || location.district.trim(),
          state: location.state.trim(),
          latitude: location.latitude ? Number(location.latitude) : undefined,
          longitude: location.longitude ? Number(location.longitude) : undefined
        },
        searchRadiusKm: Number(searchRadiusKm) || 10,
        requiredBy: requiredBy || new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        notes
      });

      // Generate AI explanation for the pool if created
      if (pool) {
        pool.aiExplanation = await SmartMandiAiService.explainSupplyPool(pool, collectionPlan);
      }

      ApiResponse.success(res, {
        requirement,
        pool,
        collectionPlan
      }, 'Buyer requirement created and matched with nearby farmers');
    } catch (err: any) {
      logger.error('[SmartMandiController] createRequirement error:', err);
      ApiResponse.error(res, 'Failed to create requirement', err.message);
    }
  };

  /**
   * GET /api/smart-mandi/requirements
   */
  getAllRequirements = async (req: Request, res: Response): Promise<void> => {
    try {
      const { buyerId } = req.query;
      const requirements = await SmartMandiMatchingService.getAllRequirements(buyerId as string);
      ApiResponse.success(res, requirements);
    } catch (err: any) {
      ApiResponse.error(res, 'Failed to fetch requirements', err.message);
    }
  };

  /**
   * GET /api/smart-mandi/requirements/:id
   */
  getRequirementById = async (req: Request, res: Response): Promise<void> => {
    try {
      const { id } = req.params;
      const requirement = await SmartMandiMatchingService.getRequirement(id);
      if (!requirement) {
        ApiResponse.error(res, 'Requirement not found', 'NOT_FOUND', 404);
        return;
      }
      const pool = await SmartMandiMatchingService.getPoolForRequirement(id);
      const collectionPlan = pool ? await SmartMandiMatchingService.getCollectionPlan(pool.id) : null;
      ApiResponse.success(res, { requirement, pool, collectionPlan });
    } catch (err: any) {
      ApiResponse.error(res, 'Failed to fetch requirement', err.message);
    }
  };

  /**
   * POST /api/smart-mandi/parse-requirement
   * AI natural language requirement extractor
   */
  parseNaturalLanguageRequirement = async (req: Request, res: Response): Promise<void> => {
    try {
      const { prompt } = req.body;
      if (!prompt) {
        ApiResponse.error(res, 'Prompt text is required', 'VALIDATION_ERROR', 400);
        return;
      }
      const parsed = await SmartMandiAiService.parseNaturalLanguageRequirement(prompt);
      ApiResponse.success(res, parsed);
    } catch (err: any) {
      ApiResponse.error(res, 'Failed to parse natural language requirement', err.message);
    }
  };

  /**
   * POST /api/smart-mandi/supplies
   * Farmer posts available supply. Automatically triggers reverse matching for active requirements.
   */
  createSupply = async (req: Request, res: Response): Promise<void> => {
    try {
      const {
        farmerId = 'farmer_demo_1',
        farmerName = 'Local Farmer',
        farmerPhone = '+91 98321 00000',
        crop,
        availableQuantityKg,
        expectedPricePerKg,
        location,
        availabilityDate,
        fieldMappingId,
        notes
      } = req.body;

      if (!crop || !availableQuantityKg || !expectedPricePerKg || !location?.district || !location?.state) {
        ApiResponse.error(res, 'Missing required fields: crop, availableQuantityKg, expectedPricePerKg, location.district, location.state', 'VALIDATION_ERROR', 400);
        return;
      }

      const { supply, matchedRequirements } = await SmartMandiMatchingService.createSupply({
        farmerId,
        farmerName,
        farmerPhone,
        crop: crop.trim(),
        availableQuantityKg: Number(availableQuantityKg),
        expectedPricePerKg: Number(expectedPricePerKg),
        location: {
          district: location.district.trim(),
          village: location.village?.trim() || location.district.trim(),
          postOffice: location.postOffice?.trim() || location.district.trim(),
          state: location.state.trim(),
          latitude: location.latitude ? Number(location.latitude) : undefined,
          longitude: location.longitude ? Number(location.longitude) : undefined
        },
        availabilityDate: availabilityDate || new Date().toISOString().split('T')[0],
        fieldMappingId,
        notes
      });

      ApiResponse.success(res, {
        supply,
        matchedRequirementsCount: matchedRequirements.length,
        matchedRequirements
      }, 'Farmer supply created and matched with active buyer requirements');
    } catch (err: any) {
      logger.error('[SmartMandiController] createSupply error:', err);
      ApiResponse.error(res, 'Failed to create supply', err.message);
    }
  };

  /**
   * GET /api/smart-mandi/supplies
   */
  getAllSupplies = async (req: Request, res: Response): Promise<void> => {
    try {
      const { farmerId } = req.query;
      const supplies = await SmartMandiMatchingService.getAllSupplies(farmerId as string);
      ApiResponse.success(res, supplies);
    } catch (err: any) {
      ApiResponse.error(res, 'Failed to fetch supplies', err.message);
    }
  };

  /**
   * GET /api/smart-mandi/supply-pools/:id
   */
  getSupplyPool = async (req: Request, res: Response): Promise<void> => {
    try {
      const { id } = req.params;
      const pool = await SmartMandiMatchingService.getPool(id);
      if (!pool) {
        ApiResponse.error(res, 'Supply pool not found', 'NOT_FOUND', 404);
        return;
      }
      const collectionPlan = await SmartMandiMatchingService.getCollectionPlan(id);
      ApiResponse.success(res, { pool, collectionPlan });
    } catch (err: any) {
      ApiResponse.error(res, 'Failed to fetch supply pool', err.message);
    }
  };

  /**
   * POST /api/smart-mandi/pools/:poolId/allocations/:supplyId/respond
   * Farmer accepts or declines an allocation in a supply pool.
   */
  respondToAllocation = async (req: Request, res: Response): Promise<void> => {
    try {
      const { poolId, supplyId } = req.params;
      const { action } = req.body; // 'ACCEPT' | 'DECLINE'

      if (action !== 'ACCEPT' && action !== 'DECLINE') {
        ApiResponse.error(res, 'Action must be ACCEPT or DECLINE', 'VALIDATION_ERROR', 400);
        return;
      }

      const { pool, success } = await SmartMandiMatchingService.respondToAllocation(poolId, supplyId, action);
      if (!success || !pool) {
        ApiResponse.error(res, 'Failed to process allocation response', 'SERVER_ERROR', 500);
        return;
      }

      ApiResponse.success(res, { pool }, `Allocation ${action.toLowerCase()}ed successfully`);
    } catch (err: any) {
      ApiResponse.error(res, 'Failed to respond to allocation', err.message);
    }
  };

  /**
   * GET /api/smart-mandi/notifications
   */
  getNotifications = async (req: Request, res: Response): Promise<void> => {
    try {
      const { recipientId, role } = req.query;
      const notifications = SmartMandiMatchingService.getNotifications(
        recipientId as string,
        role as 'BUYER' | 'FARMER'
      );
      ApiResponse.success(res, notifications);
    } catch (err: any) {
      ApiResponse.error(res, 'Failed to fetch notifications', err.message);
    }
  };

  /**
   * POST /api/smart-mandi/notifications/:id/read
   */
  markNotificationRead = async (req: Request, res: Response): Promise<void> => {
    try {
      const { id } = req.params;
      const ok = SmartMandiMatchingService.markNotificationRead(id);
      ApiResponse.success(res, { read: ok });
    } catch (err: any) {
      ApiResponse.error(res, 'Failed to update notification', err.message);
    }
  };

  /**
   * POST /api/smart-mandi/seed-demo
   * Re-seeds the Haldia Potato demonstration fixtures.
   */
  seedDemo = async (_req: Request, res: Response): Promise<void> => {
    try {
      SmartMandiMatchingService.seedDemoFixtures();
      ApiResponse.success(res, { seeded: true }, 'Haldia / Purba Medinipur demo fixtures seeded successfully');
    } catch (err: any) {
      ApiResponse.error(res, 'Failed to seed demo fixtures', err.message);
    }
  };
}
