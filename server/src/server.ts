import { createApp } from './app.js';
import { config } from './config/env.js';
import { connectDatabase } from './config/database.js';
import { logger } from './utils/logger.js';
import { startOptimizerProcess, stopOptimizerProcess } from './services/optimizerProcess.service.js';

const startServer = async () => {
  try {
    await connectDatabase();
    startOptimizerProcess();

    const app = createApp();

    const server = app.listen(config.port, () => {
      logger.info(`==================================================`);
      logger.info(`  BharatFarm Server running on port ${config.port}`);
      logger.info(`  Environment: ${config.env}`);
      logger.info(`  Mock Mode: ${config.useMockData}`);
      if (config.openRouterApiKey) {
        logger.info(`  OpenRouter API Key: Loaded (${config.openRouterApiKey.substring(0, 8)}...)`);
      } else {
        logger.warn(`  OpenRouter API Key: MISSING from .env!`);
      }
      if (config.weatherApiKey) {
        logger.info(`  Weather API Key: Loaded (OpenWeatherMap)`);
      } else {
        logger.info(`  Weather API Key: Not set (using Open-Meteo fallback)`);
      }
      logger.info(`  Health Endpoint: http://localhost:${config.port}/api/health`);
      logger.info(`==================================================`);
    });

    server.on('error', (err: any) => {
      if (err.code === 'EADDRINUSE') {
        logger.error(`Port ${config.port} is already in use. Please free port ${config.port} or set PORT in .env.`);
      } else {
        logger.error('Server error:', err);
      }
      process.exit(1);
    });

    const shutdown = (signal: string) => {
      logger.info(`Received ${signal}. Shutting down gracefully...`);
      stopOptimizerProcess();
      server.close(() => {
        logger.info('HTTP server closed.');
        process.exit(0);
      });
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  } catch (error) {
    logger.error(
      'Failed to start server:',
      error instanceof Error ? { message: error.message, stack: error.stack } : error
    );
    process.exit(1);
  }
};

startServer();
