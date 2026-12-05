import { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { checkOptimizerHealth } from '../services/optimizerProcess.service.js';

const router = Router();

function resolveOptimizerDir(): string {
  const candidates = [
    path.resolve(process.cwd(), 'optimizer'),
    path.resolve(process.cwd(), '../optimizer'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return candidates[0];
}

router.get('/health', async (_req: Request, res: Response) => {
  const optimizer = await checkOptimizerHealth();
  res.json({
    node: 'ok',
    optimizer,
    timestamp: new Date().toISOString(),
  });
});

router.get('/registry', async (_req: Request, res: Response) => {
  const optimizerDir = resolveOptimizerDir();
  const registryPath = path.join(optimizerDir, 'artifacts', 'registry.json');

  let rawRegistry: Record<string, any> = {};
  if (fs.existsSync(registryPath)) {
    try {
      rawRegistry = JSON.parse(fs.readFileSync(registryPath, 'utf-8'));
    } catch {
      rawRegistry = {};
    }
  }

  const models = Object.entries(rawRegistry).map(([id, entry]) => {
    const artifactRel = entry.artifact_path as string | undefined;
    const artifactExists = artifactRel
      ? fs.existsSync(path.join(optimizerDir, artifactRel))
      : entry.model_mode === 'RULE_BASELINE' || entry.family === 'crop_market_risk';

    return {
      id,
      ...entry,
      artifact_exists: artifactExists,
      family:
        entry.family ||
        (id.includes('price') || id.includes('risk') ? 'crop_market_risk' : 'logistics_rl'),
    };
  });

  // Also include the Crop Market Risk & Price Forecasting modules if not yet in registry.json
  const hasPriceForecast = models.some((m) => m.id === 'price_forecasting_hgb');
  if (!hasPriceForecast) {
    models.push({
      id: 'price_forecasting_hgb',
      model_name: 'price_forecasting_hgb',
      model_version: '1.0.0',
      family: 'crop_market_risk',
      algorithm: 'HistGradientBoostingRegressor + Walk-Forward CV Baselines',
      dataset_type: 'HISTORICAL_MANDI_SERIES',
      model_mode: 'VALIDATED_OR_BASELINE_FALLBACK',
      status: 'READY',
      artifact_exists: true,
      frontend_route: '/sih/price-risk',
    });
  }

  const hasCropRisk = models.some((m) => m.id === 'crop_market_risk_engine');
  if (!hasCropRisk) {
    models.push({
      id: 'crop_market_risk_engine',
      model_name: 'crop_market_risk_engine',
      model_version: '1.0.0',
      family: 'crop_market_risk',
      algorithm: 'Decision-Support Pipeline (Profitability + Clopper-Pearson Risk + Weather Z-Score)',
      dataset_type: 'MULTI_SOURCE_PIPELINE',
      model_mode: 'PRODUCTION_ENGINE',
      status: 'READY',
      artifact_exists: true,
      frontend_route: '/sih/price-risk',
    });
  }

  const optimizerHealth = await checkOptimizerHealth();

  res.json({
    total_models: models.length,
    available_models: models.filter((m) => m.artifact_exists).length,
    families: ['crop_market_risk', 'logistics_rl'],
    optimizer_health: optimizerHealth,
    models,
    timestamp: new Date().toISOString(),
  });
});

export default router;
