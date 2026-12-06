import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Sprout, ShieldCheck, TrendingUp, AlertTriangle, RefreshCw, CheckCircle2, MapPin } from 'lucide-react';
import { ApiClient } from '../../../../services/apiClient.js';
import { PriceRiskService } from '../priceRisk.service.js';
import type { RegisteredFarm, Season } from '../types/priceRisk.types.js';

type RiskLevel = 'LOW' | 'MODERATE' | 'HIGH' | 'VERY_HIGH';
interface AssessmentResult {
  assessment: {
    risk_level: RiskLevel;
    outlook: string;
    key_factors: string[];
    recommendations: string[];
    data_gaps: string[];
  };
  economics: {
    area_acres: number;
    total_yield_quintals: number;
    total_cultivation_cost_inr: number;
    break_even_price_inr_per_quintal: number;
    market_price_inr_per_quintal: number | null;
    estimated_gross_revenue_inr: number | null;
    estimated_net_return_inr: number | null;
  };
  scenario: { crop: string; season: string; district: string; state: string; assessed_at: string };
  limitations: string[];
}
const CROPS = ['Rice', 'Potato', 'Mustard', 'Maize', 'Tomato', 'Onion', 'Wheat', 'Jute', 'Chilli', 'Brinjal', 'Cabbage', 'Cauliflower'];
const SEASONS: Season[] = ['Kharif', 'Rabi', 'Zaid', 'Perennial'];
const money = (value: number | null | undefined) => value == null ? '—' : `₹${Math.round(value).toLocaleString('en-IN')}`;
const riskTheme: Record<RiskLevel, { label: string; color: string; background: string }> = {
  LOW: { label: 'Lower risk', color: '#166534', background: '#DCFCE7' },
  MODERATE: { label: 'Moderate risk', color: '#92400E', background: '#FEF3C7' },
  HIGH: { label: 'High risk', color: '#C2410C', background: '#FFEDD5' },
  VERY_HIGH: { label: 'Very high risk', color: '#B91C1C', background: '#FEE2E2' },
};

const fieldStyle: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box', border: '1px solid #D7E2D8', borderRadius: 12,
  background: '#FFFFFF', padding: '12px 13px', color: '#183A2D', fontSize: 15, outlineColor: '#2F7D4A',
};
const labelStyle: React.CSSProperties = { display: 'block', fontSize: 12, fontWeight: 700, color: '#52665A', marginBottom: 7 };

export const MobilePriceRiskPage: React.FC = () => {
  const navigate = useNavigate();
  const [farms, setFarms] = useState<RegisteredFarm[]>([]);
  const [farmsLoading, setFarmsLoading] = useState(true);
  const [farmId, setFarmId] = useState('');
  const [crop, setCrop] = useState('Rice');
  const [season, setSeason] = useState<Season>('Kharif');
  const [district, setDistrict] = useState('');
  const [state, setState] = useState('West Bengal');
  const [area, setArea] = useState('');
  const [yieldPerAcre, setYieldPerAcre] = useState('');
  const [costPerAcre, setCostPerAcre] = useState('');
  const [marketPrice, setMarketPrice] = useState('');
  const [sowingWindow, setSowingWindow] = useState('');
  const [result, setResult] = useState<AssessmentResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    PriceRiskService.getFarmsAsync()
      .then((items) => {
        if (!active) return;
        setFarms(items);
        if (items.length) {
          const farm = items[0];
          setFarmId(farm.id);
          setDistrict(farm.district || '');
          setState(farm.state || 'West Bengal');
          setArea(farm.area_acres > 0 ? String(farm.area_acres) : '');
          if (farm.primary_crops?.[0]) setCrop(farm.primary_crops[0]);
        }
      })
      .catch(() => { /* Manual location and farm inputs remain available. */ })
      .finally(() => { if (active) setFarmsLoading(false); });
    return () => { active = false; };
  }, []);

  const totalYield = useMemo(() => Number(area || 0) * Number(yieldPerAcre || 0), [area, yieldPerAcre]);
  const canSubmit = crop.trim() && district.trim() && Number(area) > 0 && Number(yieldPerAcre) > 0 && Number(costPerAcre) >= 0;

  const selectFarm = (id: string) => {
    setFarmId(id);
    const farm = farms.find((item) => item.id === id);
    if (!farm) return;
    setDistrict(farm.district || '');
    setState(farm.state || 'West Bengal');
    setArea(farm.area_acres > 0 ? String(farm.area_acres) : '');
    if (farm.primary_crops?.[0]) setCrop(farm.primary_crops[0]);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit || loading) return;
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const response = await ApiClient.post<AssessmentResult>('/crop-risk/before-you-sow', {
        crop, season, district, state, area_acres: Number(area),
        expected_yield_quintals_per_acre: Number(yieldPerAcre),
        cultivation_cost_per_acre_inr: Number(costPerAcre),
        market_price_inr_per_quintal: marketPrice.trim() ? Number(marketPrice) : null,
        sowing_window: sowingWindow.trim() || undefined,
      });
      if (!response.success || !response.data) {
        throw new Error(response.error?.message || 'Assessment could not be completed. Please try again.');
      }
      setResult(response.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const reset = () => { setResult(null); setError(''); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  return (
    <main style={{ minHeight: '100vh', background: '#F4F7F2', color: '#17382B', padding: '0 0 40px' }}>
      <header style={{ background: 'linear-gradient(135deg,#123D2B 0%,#1E6240 58%,#2B7950 100%)', color: '#fff', padding: '18px 18px 28px', borderRadius: '0 0 26px 26px' }}>
        <div style={{ maxWidth: 760, margin: '0 auto' }}>
          <button type="button" onClick={() => navigate('/home')} style={{ display: 'inline-flex', alignItems: 'center', gap: 7, border: 0, background: 'transparent', color: '#E2F2E6', padding: '5px 0', fontSize: 13, cursor: 'pointer' }}>
            <ArrowLeft size={17} /> Back to dashboard
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 18 }}>
            <div style={{ width: 42, height: 42, display: 'grid', placeItems: 'center', borderRadius: 14, background: 'rgba(255,255,255,.13)' }}><Sprout size={23} /></div>
            <div>
              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1.4, color: '#BCE5C8' }}>BHARATFARM • BEFORE YOU SOW</div>
              <h1 style={{ fontSize: 25, lineHeight: 1.15, margin: '4px 0 0', fontWeight: 800 }}>Price Risk Assessment</h1>
            </div>
          </div>
          <p style={{ color: '#E2F2E6', fontSize: 14, lineHeight: 1.55, maxWidth: 560, margin: '13px 0 0' }}>
            Understand your break-even point, review possible risks and plan your crop before investing in the season.
          </p>
        </div>
      </header>

      <div style={{ maxWidth: 760, margin: '0 auto', padding: '18px 14px 0' }}>
        {!result ? (
          <form onSubmit={submit} style={{ display: 'grid', gap: 14 }}>
            <section style={{ background: '#fff', border: '1px solid #E2EAE1', borderRadius: 18, padding: 17, boxShadow: '0 5px 18px rgba(22,54,36,.04)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 15 }}>
                <MapPin size={18} color="#2F7D4A" />
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Farm details</h2>
              </div>
              {farmsLoading ? <div style={{ height: 42, borderRadius: 10, background: '#F0F4EF', marginBottom: 12 }} /> : farms.length > 0 ? (
                <div style={{ marginBottom: 13 }}>
                  <label style={labelStyle}>Registered farm (optional)</label>
                  <select value={farmId} onChange={(e) => selectFarm(e.target.value)} style={fieldStyle}>
                    <option value="">Enter details manually</option>
                    {farms.map((farm) => <option key={farm.id} value={farm.id}>{farm.farm_name} · {farm.district}</option>)}
                  </select>
                </div>
              ) : null}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(210px,1fr))', gap: 12 }}>
                <div><label style={labelStyle}>District</label><input required value={district} onChange={(e) => setDistrict(e.target.value)} placeholder="e.g. Paschim Medinipur" style={fieldStyle} /></div>
                <div><label style={labelStyle}>State</label><input required value={state} onChange={(e) => setState(e.target.value)} style={fieldStyle} /></div>
                <div><label style={labelStyle}>Farm area (acres)</label><input required type="number" min="0.1" step="0.1" value={area} onChange={(e) => setArea(e.target.value)} placeholder="e.g. 2.5" style={fieldStyle} /></div>
                <div><label style={labelStyle}>Expected sowing window (optional)</label><input value={sowingWindow} onChange={(e) => setSowingWindow(e.target.value)} placeholder="e.g. June–July" style={fieldStyle} /></div>
              </div>
            </section>

            <section style={{ background: '#fff', border: '1px solid #E2EAE1', borderRadius: 18, padding: 17, boxShadow: '0 5px 18px rgba(22,54,36,.04)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 15 }}>
                <Sprout size={18} color="#2F7D4A" />
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Crop & season</h2>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(210px,1fr))', gap: 12 }}>
                <div><label style={labelStyle}>Crop</label><select value={crop} onChange={(e) => setCrop(e.target.value)} style={fieldStyle}>{CROPS.map((item) => <option key={item}>{item}</option>)}</select></div>
                <div><label style={labelStyle}>Season</label><select value={season} onChange={(e) => setSeason(e.target.value as Season)} style={fieldStyle}>{SEASONS.map((item) => <option key={item}>{item}</option>)}</select></div>
              </div>
            </section>

            <section style={{ background: '#fff', border: '1px solid #E2EAE1', borderRadius: 18, padding: 17, boxShadow: '0 5px 18px rgba(22,54,36,.04)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 15 }}>
                <TrendingUp size={18} color="#2F7D4A" />
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Yield & cost estimates</h2>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(210px,1fr))', gap: 12 }}>
                <div><label style={labelStyle}>Expected yield (quintals / acre)</label><input required type="number" min="0.1" step="0.1" value={yieldPerAcre} onChange={(e) => setYieldPerAcre(e.target.value)} placeholder="Enter expected yield" style={fieldStyle} /></div>
                <div><label style={labelStyle}>Cultivation cost (₹ / acre)</label><input required type="number" min="0" step="100" value={costPerAcre} onChange={(e) => setCostPerAcre(e.target.value)} placeholder="Seeds, labour, fertiliser..." style={fieldStyle} /></div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label style={labelStyle}>Expected selling price (₹ / quintal, optional)</label>
                  <input type="number" min="1" step="1" value={marketPrice} onChange={(e) => setMarketPrice(e.target.value)} placeholder="Enter a price from a mandi quote you have checked" style={fieldStyle} />
                  <p style={{ fontSize: 11, color: '#718176', margin: '6px 0 0', lineHeight: 1.5 }}>Optional. If entered, it is treated as your own unverified estimate—not a live mandi quote.</p>
                </div>
              </div>
              {Number(area) > 0 && Number(yieldPerAcre) > 0 && (
                <div style={{ marginTop: 14, padding: '11px 13px', borderRadius: 12, background: '#F0F7F0', color: '#315A40', fontSize: 13 }}>
                  Estimated harvest quantity: <strong>{totalYield.toLocaleString('en-IN', { maximumFractionDigits: 2 })} quintals</strong>
                </div>
              )}
            </section>

            {error && <div role="alert" style={{ padding: 13, borderRadius: 12, background: '#FFF1F0', color: '#B42318', border: '1px solid #FECACA', fontSize: 13 }}>{error}</div>}
            <button type="submit" disabled={!canSubmit || loading} style={{ minHeight: 52, border: 0, borderRadius: 14, background: canSubmit && !loading ? 'linear-gradient(90deg,#17613A,#2F8752)' : '#A8B8AA', color: '#fff', fontWeight: 800, fontSize: 15, cursor: canSubmit && !loading ? 'pointer' : 'not-allowed', boxShadow: '0 7px 16px rgba(27,97,58,.16)' }}>
              {loading ? 'Preparing your assessment…' : 'Assess Price Risk'}
            </button>
            <p style={{ textAlign: 'center', fontSize: 11, color: '#718176', lineHeight: 1.5, margin: '0 8px' }}>Your figures are used to calculate break-even and review the scenario. No guaranteed price or profit is promised.</p>
          </form>
        ) : (
          <div style={{ display: 'grid', gap: 14 }}>
            <section style={{ background: '#fff', border: '1px solid #E2EAE1', borderRadius: 18, padding: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                <div><div style={{ fontSize: 11, color: '#728176', fontWeight: 800, letterSpacing: 1 }}>ASSESSMENT RESULT</div><h2 style={{ margin: '5px 0 0', fontSize: 21 }}>{result.scenario.crop} · {result.scenario.season}</h2><p style={{ margin: '5px 0 0', color: '#6C7C70', fontSize: 13 }}>{result.scenario.district}, {result.scenario.state}</p></div>
                <span style={{ whiteSpace: 'nowrap', borderRadius: 99, padding: '7px 10px', fontSize: 11, fontWeight: 800, color: riskTheme[result.assessment.risk_level].color, background: riskTheme[result.assessment.risk_level].background }}>{riskTheme[result.assessment.risk_level].label}</span>
              </div>
              <p style={{ fontSize: 14, lineHeight: 1.7, color: '#405448', margin: '17px 0 0' }}>{result.assessment.outlook}</p>
            </section>

            <section style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 10 }}>
              {[
                ['Break-even price', money(result.economics.break_even_price_inr_per_quintal), 'per quintal'],
                ['Total cultivation cost', money(result.economics.total_cultivation_cost_inr), 'estimated'],
                ['Expected harvest', `${result.economics.total_yield_quintals.toLocaleString('en-IN')} qtl`, 'based on your yield input'],
                ['Estimated net return', money(result.economics.estimated_net_return_inr), result.economics.estimated_net_return_inr == null ? 'add a selling price to calculate' : 'based on entered price'],
              ].map(([title, value, note]) => <div key={title} style={{ background: '#fff', border: '1px solid #E2EAE1', borderRadius: 15, padding: 14 }}><div style={{ fontSize: 11, color: '#6B7C70', fontWeight: 700 }}>{title}</div><div style={{ fontSize: 19, fontWeight: 800, color: '#183A2D', marginTop: 7, overflowWrap: 'anywhere' }}>{value}</div><div style={{ fontSize: 10, color: '#87958A', marginTop: 4 }}>{note}</div></div>)}
            </section>

            <section style={{ background: '#fff', border: '1px solid #E2EAE1', borderRadius: 18, padding: 17 }}>
              <h3 style={{ margin: '0 0 12px', fontSize: 15, display: 'flex', alignItems: 'center', gap: 8 }}><ShieldCheck size={18} color="#2F7D4A" /> Key risk factors</h3>
              {result.assessment.key_factors.length ? result.assessment.key_factors.map((item, index) => <div key={index} style={{ display: 'flex', gap: 9, marginTop: 10, fontSize: 13, lineHeight: 1.55, color: '#405448' }}><span style={{ color: '#2F7D4A', fontWeight: 900 }}>•</span>{item}</div>) : <p style={{ fontSize: 13, color: '#718176' }}>No additional factors were returned.</p>}
            </section>

            <section style={{ background: '#fff', border: '1px solid #E2EAE1', borderRadius: 18, padding: 17 }}>
              <h3 style={{ margin: '0 0 12px', fontSize: 15, display: 'flex', alignItems: 'center', gap: 8 }}><CheckCircle2 size={18} color="#2F7D4A" /> Suggested actions</h3>
              {result.assessment.recommendations.map((item, index) => <div key={index} style={{ display: 'flex', gap: 10, padding: '10px 0', borderBottom: index === result.assessment.recommendations.length - 1 ? 0 : '1px solid #EDF1EC', fontSize: 13, lineHeight: 1.55, color: '#405448' }}><span style={{ width: 22, height: 22, flex: '0 0 22px', borderRadius: 99, display: 'grid', placeItems: 'center', background: '#E8F4EA', color: '#27633C', fontWeight: 800, fontSize: 11 }}>{index + 1}</span>{item}</div>)}
            </section>

            {(result.assessment.data_gaps.length > 0 || result.limitations.length > 0) && <section style={{ background: '#FFFDF5', border: '1px solid #F1E7C5', borderRadius: 16, padding: 15 }}>
              <h3 style={{ margin: '0 0 9px', fontSize: 13, display: 'flex', alignItems: 'center', gap: 7, color: '#7A5A16' }}><AlertTriangle size={16} /> Data notes & limitations</h3>
              {[...result.assessment.data_gaps, ...result.limitations].map((item, index) => <p key={index} style={{ fontSize: 11, lineHeight: 1.55, color: '#76663F', margin: '6px 0' }}>• {item}</p>)}
            </section>}
            <button type="button" onClick={reset} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 50, borderRadius: 13, border: '1px solid #CBDCCB', background: '#fff', color: '#245B39', fontWeight: 800, cursor: 'pointer' }}><RefreshCw size={16} /> New assessment</button>
            <p style={{ textAlign: 'center', color: '#849187', fontSize: 10, lineHeight: 1.5 }}>Assessment time: {new Date(result.scenario.assessed_at).toLocaleString('en-IN')} · Scenario guidance only; not a guarantee of market outcome.</p>
          </div>
        )}
      </div>
    </main>
  );
};
