import { Router } from 'express';
import healthRoutes from './health.routes.js';
import authRoutes from './auth.routes.js';
import aiRoutes from './ai.routes.js';
import pushRoutes from './push.routes.js';
import cropRiskRoutes from './cropRisk.routes.js';
import climateRiskRoutes from './climateRisk.routes.js';
import foodSecurityRoutes from './foodSecurity.routes.js';
import smartMandiRoutes from './smartMandi.routes.js';
import insuranceRoutes from './insurance.routes.js';
import weatherRoutes from './weather.routes.js';
import logisticsRoutes from './logistics.routes.js';
import farmerRoutes from './farmer.routes.js';
import transporterRoutes from './transporter.routes.js';
import poolsRoutes from './pools.routes.js';
import bookingsRoutes from './bookings.routes.js';
import driverRoutes from './driver.routes.js';
import salesRoutes from './sales.routes.js';
import transportRoutes from './transport.routes.js';
import modelsRoutes from './models.routes.js';
import { whatsappRoutes, callRoutes } from '../modules/sahayak/index.js';

const aggregateRouter = Router();

aggregateRouter.use('/', healthRoutes);
aggregateRouter.use('/auth', authRoutes);
aggregateRouter.use('/ai', aiRoutes);
aggregateRouter.use('/push', pushRoutes);
aggregateRouter.use('/crop-risk', cropRiskRoutes);
aggregateRouter.use('/climate-risk', climateRiskRoutes);
aggregateRouter.use('/weather', weatherRoutes);
aggregateRouter.use('/food-security', foodSecurityRoutes);
aggregateRouter.use('/smart-mandi', smartMandiRoutes);
aggregateRouter.use('/insurance', insuranceRoutes);
aggregateRouter.use('/logistics', logisticsRoutes);
aggregateRouter.use('/farmer', farmerRoutes);
aggregateRouter.use('/transporter', transporterRoutes);
aggregateRouter.use('/pools', poolsRoutes);
aggregateRouter.use('/driver', driverRoutes);
aggregateRouter.use('/', bookingsRoutes);
aggregateRouter.use('/transport', transportRoutes);
aggregateRouter.use('/models', modelsRoutes);
aggregateRouter.use('/sales', salesRoutes);
aggregateRouter.use('/sahayak/whatsapp', whatsappRoutes);
aggregateRouter.use('/sahayak/call', callRoutes);

export default aggregateRouter;

