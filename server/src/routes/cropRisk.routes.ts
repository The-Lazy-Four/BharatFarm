import { Router } from 'express';
import { CropRiskController } from '../controllers/cropRisk.controller.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { aiRateLimiter } from '../middleware/aiRateLimit.middleware.js';
import { authenticateToken } from '../middleware/auth.middleware.js';

const router = Router();
const controller = new CropRiskController();

// Require authentication for all crop-risk endpoints
router.use(authenticateToken);

// The map is a read-only location lookup, not an AI operation; market changes
// should not consume the analysis rate limit.
router.get('/market-map', asyncHandler(controller.marketMap));

// Apply AI Rate Limiter (15 req/min)
router.use(aiRateLimiter(60000, 15));

// POST /api/crop-risk/analyze
router.post('/analyze', asyncHandler(controller.analyzeCropRisk));

// POST /api/crop-risk/compare
router.post('/compare', asyncHandler(controller.compareCrops));

// POST /api/crop-risk/what-if
router.post('/what-if', asyncHandler(controller.whatIfScenario));

// POST /api/crop-risk/simulate (legacy alias)
router.post('/simulate', asyncHandler(controller.simulateWhatIf));

// POST /api/crop-risk/price-forecast
router.post('/price-forecast', asyncHandler(controller.priceForecast));

// GET /api/crop-risk/model-status
router.get('/model-status', asyncHandler(controller.getModelStatus));

// GET /api/crop-risk/data-status
router.get('/data-status', asyncHandler(controller.getDataStatus));

export default router;
