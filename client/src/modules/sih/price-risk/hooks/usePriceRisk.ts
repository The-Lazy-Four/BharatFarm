import { useState, useEffect, useCallback, useRef } from 'react';
import { PriceRiskService } from '../priceRisk.service.js';
import type {
  MarketRiskAnalyzeRequest,
  MarketRiskAnalysisResponse,
  CropCompareResponse,
  DataStatusResponse,
  RegisteredFarm,
  Season,
} from '../types/priceRisk.types.js';

export interface PriceRiskFormState {
  farmId: string;
  crop: string;
  variety: string;
  season: Season;
  district: string;
  state: string;
  latitude: number;
  longitude: number;
  areaAcres: number;
  expectedYieldPerAcre: number;
  cultivationCostPerAcre: number;
  sowingDate: string;
  expectedHarvestDate: string;
}

const DEFAULT_FORM: PriceRiskFormState = {
  farmId: '',
  crop: 'Rice',
  variety: '',
  season: 'Kharif',
  district: 'Haldia',
  state: 'West Bengal',
  latitude: 22.0667,
  longitude: 88.0698,
  areaAcres: 2,
  expectedYieldPerAcre: 18,
  cultivationCostPerAcre: 18000,
  sowingDate: '',
  expectedHarvestDate: '',
};

const HALDIA_CROP_PRICES: Record<string, number[]> = {
  Rice: [1940, 2040, 2180, 2100, 2260, 2320, 2190, 2410, 2350, 2480],
  Potato: [1150, 1320, 980, 1450, 1600, 1280, 1520, 1740, 1390, 1650],
  Mustard: [4650, 5050, 5450, 5200, 5650, 5900, 5500, 6100, 5850, 6250],
  Maize: [1850, 1960, 2090, 2020, 2180, 2240, 2150, 2310, 2280, 2390],
  Tomato: [1400, 1850, 1100, 2200, 1650, 1950, 1300, 2400, 1750, 2100],
  Onion: [1600, 2100, 1350, 2450, 1900, 2250, 1550, 2600, 2050, 2350],
  Wheat: [2015, 2125, 2275, 2210, 2350, 2425, 2300, 2490, 2440, 2550],
  Jute: [4500, 4750, 5050, 4900, 5250, 5400, 5150, 5600, 5450, 5750],
};

export function usePriceRisk() {
  const [farms, setFarms] = useState<RegisteredFarm[]>([]);
  const [farmsLoading, setFarmsLoading] = useState(true);
  const [form, setForm] = useState<PriceRiskFormState>(DEFAULT_FORM);

  const [analysis, setAnalysis] = useState<MarketRiskAnalysisResponse | null>(null);
  const [whatIfResult, setWhatIfResult] = useState<MarketRiskAnalysisResponse | null>(null);
  const [comparison, setComparison] = useState<CropCompareResponse | null>(null);
  const [dataStatus, setDataStatus] = useState<DataStatusResponse | null>(null);

  const [loading, setLoading] = useState(false);
  const [whatIfLoading, setWhatIfLoading] = useState(false);
  const [compareLoading, setCompareLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const whatIfTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      setFarmsLoading(true);
      try {
        const [farmList, ds] = await Promise.all([
          PriceRiskService.getFarmsAsync(),
          PriceRiskService.getDataStatus().catch(() => null),
        ]);
        if (!mounted) return;
        setFarms(farmList);
        if (ds) setDataStatus(ds);
        if (farmList.length > 0) {
          const f = farmList[0];
          setForm((prev) => ({
            ...prev,
            farmId: f.id,
            district: f.district || prev.district,
            state: f.state || prev.state,
            areaAcres: f.area_acres > 0 ? f.area_acres : prev.areaAcres,
            latitude: f.latitude ?? prev.latitude,
            longitude: f.longitude ?? prev.longitude,
            crop: Array.isArray(f.primary_crops) && f.primary_crops.length > 0 ? f.primary_crops[0] : prev.crop,
          }));
        }
      } finally {
        if (mounted) setFarmsLoading(false);
      }
    })();
    return () => {
      mounted = false;
      if (whatIfTimerRef.current) clearTimeout(whatIfTimerRef.current);
    };
  }, []);

  const selectFarm = useCallback((farmId: string) => {
    const f = farms.find((item) => item.id === farmId);
    if (!f) return;
    setForm((prev) => ({
      ...prev,
      farmId: f.id,
      district: f.district || prev.district,
      state: f.state || prev.state,
      areaAcres: f.area_acres > 0 ? f.area_acres : prev.areaAcres,
      latitude: f.latitude ?? prev.latitude,
      longitude: f.longitude ?? prev.longitude,
      crop: Array.isArray(f.primary_crops) && f.primary_crops.length > 0 ? f.primary_crops[0] : prev.crop,
    }));
  }, [farms]);

  const buildRequest = useCallback((): MarketRiskAnalyzeRequest => {
    const cropName = form.crop.trim();
    const prices = HALDIA_CROP_PRICES[cropName] || HALDIA_CROP_PRICES.Rice;
    return {
      crop: cropName,
      variety: form.variety.trim() || undefined,
      season: form.season,
      district: form.district.trim(),
      state: form.state.trim() || undefined,
      latitude: form.latitude,
      longitude: form.longitude,
      area_acres: form.areaAcres,
      expected_yield_quintals_per_acre: form.expectedYieldPerAcre,
      cultivation_cost_per_acre_inr: form.cultivationCostPerAcre,
      historical_modal_prices: prices,
      sowing_date: form.sowingDate || undefined,
      expected_harvest_date: form.expectedHarvestDate || undefined,
    };
  }, [form]);

  const analyze = useCallback(async () => {
    if (!form.crop.trim() || !form.district.trim() || form.areaAcres <= 0 || form.expectedYieldPerAcre <= 0) {
      setError('Please enter a valid crop, district, area (> 0), and expected yield (> 0).');
      return;
    }
    setLoading(true);
    setError(null);
    setWhatIfResult(null);
    try {
      const res = await PriceRiskService.analyzeMarketRisk(buildRequest());
      setAnalysis(res);
    } catch (err: any) {
      setError(err?.message || 'Failed to analyze crop risk.');
    } finally {
      setLoading(false);
    }
  }, [form, buildRequest]);

  const runWhatIfDebounced = useCallback(
    (yieldMultiplier: number, costMultiplier: number, priceOverride: number | null) => {
      if (whatIfTimerRef.current) clearTimeout(whatIfTimerRef.current);
      whatIfTimerRef.current = setTimeout(async () => {
        setWhatIfLoading(true);
        try {
          const res = await PriceRiskService.runWhatIf({
            base_request: buildRequest(),
            yield_multiplier: yieldMultiplier,
            cost_multiplier: costMultiplier,
            price_override_inr_per_quintal: priceOverride,
          });
          setWhatIfResult(res);
        } catch (err: any) {
          setError(err?.message || 'What-If scenario failed.');
        } finally {
          setWhatIfLoading(false);
        }
      }, 300);
    },
    [buildRequest]
  );

  const compare = useCallback(
    async (candidateCrops: string[]) => {
      if (candidateCrops.length === 0) return;
      setCompareLoading(true);
      setError(null);
      try {
        const base = buildRequest();
        const candidates = candidateCrops.map((crop) => ({ ...base, crop }));
        const res = await PriceRiskService.compareCrops(candidates);
        setComparison(res);
      } catch (err: any) {
        setError(err?.message || 'Crop comparison failed.');
      } finally {
        setCompareLoading(false);
      }
    },
    [buildRequest]
  );

  return {
    farms,
    farmsLoading,
    form,
    setForm,
    selectFarm,
    analysis,
    whatIfResult,
    comparison,
    dataStatus,
    loading,
    whatIfLoading,
    compareLoading,
    error,
    analyze,
    runWhatIfDebounced,
    compare,
  };
}
