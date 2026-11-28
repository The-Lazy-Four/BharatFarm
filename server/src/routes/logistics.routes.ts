import { Router, Request, Response } from 'express';
import { authenticateToken } from '../middleware/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { MarketSelectionService } from '../services/logistics/marketSelection.service.js';
import { FarmerGroupingService } from '../services/logistics/farmerGrouping.service.js';
import { RoadRoutingService } from '../services/logistics/roadRouting.service.js';
import { CostAllocationService } from '../services/logistics/costAllocation.service.js';
import { BookingLifecycleService } from '../services/logistics/bookingLifecycle.service.js';

const router = Router();

router.use(authenticateToken);

router.post(
  '/markets/evaluate',
  asyncHandler(async (req: Request, res: Response) => {
    const { listing, candidates } = req.body;
    if (!listing || !Array.isArray(candidates)) {
      return ApiResponse.error(res, 'listing and candidates array are required', 'BAD_REQUEST', 400);
    }
    const result = MarketSelectionService.evaluateMarkets(listing, candidates);
    return ApiResponse.success(res, result, 'Market evaluation completed');
  })
);

router.post(
  '/groups/form',
  asyncHandler(async (req: Request, res: Response) => {
    const { listings, constraints } = req.body;
    if (!Array.isArray(listings) || !constraints) {
      return ApiResponse.error(res, 'listings array and constraints are required', 'BAD_REQUEST', 400);
    }
    const groups = FarmerGroupingService.formBulkGroups(listings, constraints);
    return ApiResponse.success(res, { groups }, 'Bulk groups formed');
  })
);

router.post(
  '/routes/optimize',
  asyncHandler(async (req: Request, res: Response) => {
    const { pickupStops, destination, vehicleCapacityKg, objective, costPerKmInr } = req.body;
    if (!Array.isArray(pickupStops) || !destination || !vehicleCapacityKg) {
      return ApiResponse.error(res, 'pickupStops, destination, and vehicleCapacityKg are required', 'BAD_REQUEST', 400);
    }
    const points = [...pickupStops, destination];
    const matrix = await RoadRoutingService.fetchRoadMatrix(points);
    const route = await RoadRoutingService.optimizeWithOrToolsOrFallback({
      pickupStops,
      destination,
      vehicleCapacityKg,
      objective,
      costPerKmInr,
      matrix
    });
    return ApiResponse.success(res, route, 'Route optimization completed');
  })
);

router.post(
  '/costs/allocate',
  asyncHandler(async (req: Request, res: Response) => {
    const allocation = CostAllocationService.allocateGroupCost(req.body);
    return ApiResponse.success(res, allocation, 'Transport cost allocated');
  })
);

router.post(
  '/bookings/transition',
  asyncHandler(async (req: Request, res: Response) => {
    const { from, to } = req.body;
    BookingLifecycleService.assertTransition(from, to);
    return ApiResponse.success(res, { from, to, valid: true }, 'Transition is valid');
  })
);

router.post(
  '/outcomes/compare',
  asyncHandler(async (req: Request, res: Response) => {
    const comparison = BookingLifecycleService.computeActualSaleOutcome(req.body);
    return ApiResponse.success(res, comparison, 'Outcome comparison computed');
  })
);

export default router;

import { OptimizerClientService } from '../services/logistics/optimizerClient.service.js';

router.get('/optimizer-health', asyncHandler(async (_req, res) => {
  const health = await OptimizerClientService.checkHealth();
  res.json({ success: true, data: health });
}));

router.post('/optimize-vrp', authenticateToken, asyncHandler(async (req, res) => {
  const result = await OptimizerClientService.optimizeMultiVehicleVRP(req.body);
  res.json({ success: true, data: result });
}));
