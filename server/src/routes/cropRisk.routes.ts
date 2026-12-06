import { Router } from 'express';
import { CropRiskController } from '../controllers/cropRisk.controller.js';
import { BeforeYouSowController } from '../controllers/beforeYouSow.controller.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { aiRateLimiter } from '../middleware/aiRateLimit.middleware.js';
import { authenticateToken } from '../middleware/auth.middleware.js';

const router = Router();
const controller = new CropRiskController();
const beforeYouSowController = new BeforeYouSowController();

// Require authentication for all crop-risk endpoints
router.use(authenticateToken);

// Apply AI Rate Limiter (15 req/min)
router.use(aiRateLimiter(60000, 15));

// POST /api/crop-risk/before-you-sow
router.post('/before-you-sow', asyncHandler(beforeYouSowController.assess));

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
