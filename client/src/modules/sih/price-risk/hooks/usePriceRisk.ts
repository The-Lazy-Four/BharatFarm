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
      // Empty by design: the optimizer must use its provenance-tracked local mandi history.
      // Never send fabricated or hand-entered sample prices as historical observations.
      historical_modal_prices: [],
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
    } catch (err) {
      setAnalysis(null);
      setError(err instanceof Error ? err.message : 'Price-risk analysis service is unavailable.');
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
        } catch (err) {
          setWhatIfResult(null);
          setError(err instanceof Error ? err.message : 'What-if service is unavailable.');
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
      } catch (err) {
        setComparison(null);
        setError(err instanceof Error ? err.message : 'Crop comparison service is unavailable.');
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
