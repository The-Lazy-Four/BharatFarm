import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePriceRisk } from '../hooks/usePriceRisk.js';
import { useLocationWeather } from '../../../../context/LocationWeatherContext.js';
import type { Season } from '../types/priceRisk.types.js';

const SEASONS: Season[] = ['Kharif', 'Rabi', 'Zaid', 'Perennial'];
const CROP_OPTIONS = ['Rice', 'Potato', 'Mustard', 'Maize', 'Tomato', 'Onion', 'Wheat', 'Jute'];
const COMPARE_CANDIDATES = ['Rice', 'Potato', 'Mustard', 'Maize', 'Tomato'];
const friendlyStatus = (value: string) => ({ DOWNLOADED: 'Available', AVAILABLE: 'Available', API_KEY_NOT_CONFIGURED: 'Updating', UNAVAILABLE: 'Not available' } as Record<string, string>)[value] || 'Updating';

export const DesktopPriceRiskPage: React.FC = () => {
  const navigate = useNavigate();
  const { location: liveLocation, weather: liveWeather } = useLocationWeather();
  const {
    farms,
    mandiOptions,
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
  } = usePriceRisk();

  const [yieldMult, setYieldMult] = useState(1.0);
  const [costMult, setCostMult] = useState(1.0);
  const [priceOverride, setPriceOverride] = useState<string>('');
  const [selectedCompare, setSelectedCompare] = useState<string[]>(['Rice', 'Potato', 'Maize']);

  const activeResult = whatIfResult || analysis;
  const hasGemini = Boolean((activeResult as any)?.gemini_analysis);
  const gemini = (activeResult as any)?.gemini_analysis;

  const handleWhatIfChange = (y: number, c: number, p: string) => {
    setYieldMult(y);
    setCostMult(c);
    setPriceOverride(p);
    const parsedPrice = p.trim() ? Number(p) : null;
    runWhatIfDebounced(y, c, parsedPrice && parsedPrice > 0 ? parsedPrice : null);
  };

  return (
    <div style={{ minHeight: '100vh', background: 'linear-gradient(180deg, #EEF4EE 0%, #F7F9F6 100%)', color: '#15372F', padding: '24px', fontFamily: 'inherit' }}>
      <div style={{ maxWidth: '1220px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '22px' }}>
        {/* Header */}
        <div style={{ background: 'linear-gradient(135deg, #12352B 0%, #1B5E20 55%, #2E7D32 100%)', color: '#FFFFFF', borderRadius: '20px', padding: '28px', boxShadow: '0 12px 28px rgba(21, 55, 47, 0.16)', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '16px' }}>
          <div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#C8E6C9', background: 'rgba(255,255,255,0.12)', padding: '4px 10px', borderRadius: '999px' }}>
              <span>Crop Planning</span>
              <span>•</span>
              <span>Before You Sow</span>
            </div>
            <h1 style={{ fontSize: '26px', fontWeight: 800, margin: '10px 0 0 0', letterSpacing: '-0.02em' }}>Price Risk &amp; Crop Market Intelligence</h1>
            <p style={{ fontSize: '14px', color: '#E8F5E9', margin: '6px 0 0 0', opacity: 0.92 }}>
              Evaluate break-even price, historical mandi downside risk, local supply context, and weather exposure before sowing.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            {liveWeather && (
              <span style={{ padding: '6px 12px', borderRadius: '999px', fontSize: '12px', fontWeight: 600, background: 'rgba(255,255,255,0.16)', color: '#FFFFFF', border: '1px solid rgba(255,255,255,0.28)' }}>
                {liveLocation.district}: {liveWeather.temperatureC}°C • {liveWeather.humidityPercent}% RH
              </span>
            )}
            <button
              type="button"
              onClick={() => navigate('/home')}
              style={{ padding: '9px 16px', borderRadius: '10px', fontSize: '14px', fontWeight: 600, border: '1px solid rgba(255,255,255,0.3)', background: 'rgba(255,255,255,0.12)', color: '#FFFFFF', cursor: 'pointer' }}
            >
              ← Back
            </button>
            <button
              type="button"
              onClick={() => navigate('/sih/farmer-registration')}
              style={{ padding: '9px 16px', borderRadius: '10px', fontSize: '14px', fontWeight: 600, border: 'none', background: '#FFFFFF', color: '#15372F', cursor: 'pointer', boxShadow: '0 2px 8px rgba(0,0,0,0.12)' }}
            >
              Manage Farms
            </button>
          </div>
        </div>

        {/* Main Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(320px, 380px) 1fr', gap: '24px', alignItems: 'start' }}>
          {/* Left: Structured Form */}
          <div style={{ background: '#FFFFFF', borderRadius: '16px', border: '1px solid #DCE5DC', padding: '24px', boxShadow: '0 1px 3px rgba(0,0,0,0.04)', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <h2 style={{ fontSize: '18px', fontWeight: 600, margin: 0 }}>1. Farm &amp; Crop Inputs</h2>

            {farmsLoading ? (
              <div style={{ height: '40px', background: '#EEF3EE', borderRadius: '10px' }} />
            ) : farms.length > 0 ? (
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#4A6158', marginBottom: '4px' }}>Registered Farm</label>
                <select
                  value={form.farmId}
                  onChange={(e) => selectFarm(e.target.value)}
                  style={{ width: '100%', borderRadius: '10px', border: '1px solid #CBD8CB', padding: '8px 12px', fontSize: '14px', background: '#FFFFFF' }}
                >
                  {farms.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.farm_name} — {f.district}, {f.state} ({f.area_acres} ac)
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div style={{ padding: '12px', borderRadius: '10px', background: '#FFF8E1', border: '1px solid #FFE082', fontSize: '12px', color: '#6D4C00' }}>
                No registered farm found. Enter your district and area below, or{' '}
                <button
                  type="button"
                  onClick={() => navigate('/sih/farmer-registration')}
                  style={{ textDecoration: 'underline', fontWeight: 600, background: 'none', border: 'none', color: '#6D4C00', cursor: 'pointer', padding: 0 }}
                >
                  register a farm
                </button>.
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#4A6158', marginBottom: '4px' }}>Crop</label>
                <select
                  value={form.crop}
                  onChange={(e) => setForm({ ...form, crop: e.target.value })}
                  style={{ width: '100%', boxSizing: 'border-box', borderRadius: '10px', border: '1px solid #CBD8CB', padding: '8px 12px', fontSize: '14px', background: '#FFFFFF' }}
                >
                  {CROP_OPTIONS.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#4A6158', marginBottom: '4px' }}>Season</label>
                <select
                  value={form.season}
                  onChange={(e) => setForm({ ...form, season: e.target.value as Season })}
                  style={{ width: '100%', boxSizing: 'border-box', borderRadius: '10px', border: '1px solid #CBD8CB', padding: '8px 12px', fontSize: '14px', background: '#FFFFFF' }}
                >
                  {SEASONS.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#4A6158', marginBottom: '4px' }}>Mandi / Market</label>
              <input type="search" list="price-risk-mandis" value={form.mandi} placeholder="Search mandi or market" onChange={(e) => setForm({ ...form, mandi: e.target.value })} style={{ width: '100%', boxSizing: 'border-box', borderRadius: '10px', border: '1px solid #CBD8CB', padding: '8px 12px', fontSize: '14px' }} />
              <datalist id="price-risk-mandis">{mandiOptions.map((market) => <option key={market.mandi_id} value={market.market_name}>{market.district}, {market.state}</option>)}</datalist>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#4A6158', marginBottom: '4px' }}>District</label>
                <input
                  type="text"
                  value={form.district}
                  onChange={(e) => setForm({ ...form, district: e.target.value })}
                  style={{ width: '100%', boxSizing: 'border-box', borderRadius: '10px', border: '1px solid #CBD8CB', padding: '8px 12px', fontSize: '14px' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#4A6158', marginBottom: '4px' }}>State</label>
                <input
                  type="text"
                  value={form.state}
                  onChange={(e) => setForm({ ...form, state: e.target.value })}
                  style={{ width: '100%', boxSizing: 'border-box', borderRadius: '10px', border: '1px solid #CBD8CB', padding: '8px 12px', fontSize: '14px' }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#4A6158', marginBottom: '4px' }}>Area (ac)</label>
                <input
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={form.areaAcres}
                  onChange={(e) => setForm({ ...form, areaAcres: Number(e.target.value) })}
                  style={{ width: '100%', boxSizing: 'border-box', borderRadius: '10px', border: '1px solid #CBD8CB', padding: '8px 10px', fontSize: '14px' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#4A6158', marginBottom: '4px' }}>Yield (qtl/ac)</label>
                <input
                  type="number"
                  min="0.5"
                  step="0.5"
                  value={form.expectedYieldPerAcre}
                  onChange={(e) => setForm({ ...form, expectedYieldPerAcre: Number(e.target.value) })}
                  style={{ width: '100%', boxSizing: 'border-box', borderRadius: '10px', border: '1px solid #CBD8CB', padding: '8px 10px', fontSize: '14px' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#4A6158', marginBottom: '4px' }}>Cost (₹/ac)</label>
                <input
                  type="number"
                  min="0"
                  step="500"
                  value={form.cultivationCostPerAcre}
                  onChange={(e) => setForm({ ...form, cultivationCostPerAcre: Number(e.target.value) })}
                  style={{ width: '100%', boxSizing: 'border-box', borderRadius: '10px', border: '1px solid #CBD8CB', padding: '8px 10px', fontSize: '14px' }}
                />
              </div>
            </div>

            {error && (
              <div style={{ padding: '12px', borderRadius: '10px', background: '#FEF2F2', border: '1px solid #FECACA', fontSize: '12px', color: '#B91C1C' }}>
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={analyze}
              disabled={loading}
              style={{ width: '100%', padding: '12px', borderRadius: '12px', background: '#1B5E20', color: '#FFFFFF', fontWeight: 700, fontSize: '14px', border: 'none', cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? 0.6 : 1 }}
            >
              {loading ? 'Analyzing Crop Risk...' : 'ANALYZE CROP RISK'}
            </button>

            {/* Data Provenance Summary */}
            {dataStatus && (
              <div style={{ paddingTop: '14px', borderTop: '1px solid #E5ECE5', display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12px', color: '#4A6158' }}>
                <div style={{ fontWeight: 700, color: '#15372F' }}>Dataset Availability</div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Weather (ERA5)</span>
                  <span style={{ fontWeight: 600 }}>{friendlyStatus(dataStatus.weather.status)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Mandi (AGMARKNET)</span>
                  <span style={{ fontWeight: 600 }}>{friendlyStatus(dataStatus.mandi_prices.status)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Crop APY (DES)</span>
                  <span style={{ fontWeight: 600 }}>{friendlyStatus(dataStatus.crop_statistics.status)}</span>
                </div>
              </div>
            )}
          </div>

          {/* Right: Results Dashboard */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {loading && (
              <div style={{ background: '#FFFFFF', borderRadius: '16px', border: '1px solid #DCE5DC', padding: '32px', textAlign: 'center', fontSize: '14px', color: '#4A6158' }}>
                Preparing your local market report…
              </div>
            )}

            {!loading && !activeResult && (
              <div style={{ background: '#FFFFFF', borderRadius: '16px', border: '1px solid #DCE5DC', padding: '48px 24px', textAlign: 'center' }}>
                <div style={{ fontSize: '18px', fontWeight: 700 }}>Ready to Analyze</div>
                <p style={{ fontSize: '14px', color: '#4A6158', marginTop: '8px' }}>
                  Select your farm, crop, area, expected yield, and cultivation cost, then click <strong>ANALYZE CROP RISK</strong>.
                </p>
              </div>
            )}

            {hasGemini && gemini && <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}><div style={{ background: '#FFFFFF', borderRadius: 16, border: '1px solid #DCE5DC', padding: 24 }}><div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}><div><div style={{ color: '#4A6158', fontSize: 12 }}>Smart Price Intelligence</div><h2 style={{ margin: '6px 0 0', fontSize: 22 }}>{gemini.crop} · {gemini.mandi}</h2></div><div style={{ textAlign: 'right' }}><div style={{ fontSize: 12, color: '#4A6158' }}>Price risk</div><strong style={{ fontSize: 30 }}>{gemini.risk_score == null ? '—' : gemini.risk_score}</strong><div style={{ color: '#246B48', fontWeight: 800 }}>{gemini.risk_level}</div></div></div><p style={{ margin: '18px 0 0', color: '#355347', lineHeight: 1.55 }}>{gemini.historical_analysis.summary}</p></div><div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))', gap: 16 }}>{[['Expected direction', gemini.price_direction], ['Recommendation', `${gemini.recommendation.decision}: ${gemini.recommendation.explanation}`], ['Recovery outlook', `${gemini.recovery_outlook.status}: ${gemini.recovery_outlook.summary}${gemini.recovery_outlook.horizon ? ` (${gemini.recovery_outlook.horizon})` : ''}`], ['Supply pressure', `${gemini.supply_pressure.status}: ${gemini.supply_pressure.summary}`]].map(([title, value]) => <div key={title} style={{ background: '#FFFFFF', borderRadius: 16, border: '1px solid #DCE5DC', padding: 18 }}><div style={{ fontSize: 12, color: '#4A6158', fontWeight: 700 }}>{title}</div><p style={{ margin: '8px 0 0', lineHeight: 1.5 }}>{value}</p></div>)}</div><div style={{ background: '#FFFFFF', borderRadius: 16, border: '1px solid #DCE5DC', padding: 20 }}><h3 style={{ margin: '0 0 10px' }}>What informed this view</h3><ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.6 }}>{[...gemini.historical_analysis.measured_facts, ...gemini.risk_factors, ...gemini.positive_indicators].map((item: string, index: number) => <li key={`${item}-${index}`}>{item}</li>)}</ul><div style={{ marginTop: 14, fontSize: 12, color: '#52665B' }}>Confidence: {gemini.confidence_level} · Period: {gemini.analysis_period}</div><p style={{ margin: '10px 0 0', fontSize: 12, color: '#52665B' }}>{gemini.methodology_note}</p></div>{gemini.alternative_crop_analysis.status !== 'UNAVAILABLE' && <div style={{ background: '#F0F7EF', borderRadius: 16, padding: 18 }}><h3 style={{ margin: '0 0 8px' }}>Alternative crops</h3>{gemini.alternative_crop_analysis.crops.map((item: any) => <div key={item.crop}><strong>{item.crop}</strong> · {item.reason}</div>)}</div>}<div style={{ background: '#FFF8E1', borderRadius: 16, padding: 16, fontSize: 12, color: '#6D4C00' }}>Data limitations: {gemini.data_limitations.join(' ')}</div></div>}
            {activeResult && !hasGemini && (
              <>
                {activeResult.field_outlook && <div style={{ background: '#F0F7EF', borderRadius: '16px', border: '1px solid #CFE3CF', padding: '18px 20px' }}><div style={{ fontSize: '12px', fontWeight: 800, color: '#246B48', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Field outlook</div><div style={{ fontSize: '18px', fontWeight: 800, color: '#15372F', marginTop: 6 }}>{activeResult.field_outlook.headline}</div><p style={{ margin: '6px 0 0', color: '#426052', lineHeight: 1.5 }}>{activeResult.field_outlook.guidance}</p></div>}
                {/* Profitability Cards */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '16px' }}>
                  <div style={{ background: '#FFFFFF', borderRadius: '16px', border: '1px solid #DCE5DC', padding: '16px' }}>
                    <div style={{ fontSize: '12px', color: '#4A6158' }}>Break-Even Price</div>
                    <div style={{ fontSize: '20px', fontWeight: 700, marginTop: '4px' }}>
                      ₹{activeResult.profitability.break_even_price_inr_per_quintal.toLocaleString('en-IN')}/qtl
                    </div>
                  </div>
                  <div style={{ background: '#FFFFFF', borderRadius: '16px', border: '1px solid #DCE5DC', padding: '16px' }}>
                    <div style={{ fontSize: '12px', color: '#4A6158' }}>Total Cultivation Cost</div>
                    <div style={{ fontSize: '20px', fontWeight: 700, marginTop: '4px' }}>
                      ₹{activeResult.profitability.total_cultivation_cost_inr.toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div style={{ background: '#FFFFFF', borderRadius: '16px', border: '1px solid #DCE5DC', padding: '16px' }}>
                    <div style={{ fontSize: '12px', color: '#4A6158' }}>Expected Output</div>
                    <div style={{ fontSize: '20px', fontWeight: 700, marginTop: '4px' }}>
                      {activeResult.expected_yield_quintals} qtl
                    </div>
                  </div>
                  <div style={{ background: '#FFFFFF', borderRadius: '16px', border: '1px solid #DCE5DC', padding: '16px' }}>
                    <div style={{ fontSize: '12px', color: '#4A6158' }}>Expected Net Return</div>
                    <div style={{ fontSize: '20px', fontWeight: 700, marginTop: '4px' }}>
                      {activeResult.profitability.expected_net_return_inr != null
                        ? `₹${activeResult.profitability.expected_net_return_inr.toLocaleString('en-IN')}`
                        : 'Unavailable (No Mandi Price)'}
                    </div>
                  </div>
                </div>

                {/* Market Risk & Empirical Evidence */}
                <div style={{ background: '#FFFFFF', borderRadius: '16px', border: '1px solid #DCE5DC', padding: '24px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                    <h3 style={{ fontSize: '16px', fontWeight: 600, margin: 0 }}>Empirical Market Risk &amp; Downside</h3>
                    <span style={{ fontSize: '12px', padding: '4px 10px', borderRadius: '999px', background: '#F0F4F0', fontWeight: 600 }}>
                      {activeResult.market_risk.empirical_risk_status}
                    </span>
                  </div>
                  {activeResult.market_risk.empirical_risk_status === 'COMPUTED' ? (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px', fontSize: '14px' }}>
                      <div>
                        <span style={{ color: '#4A6158' }}>Median Modal Price: </span>
                        <strong>₹{activeResult.market_risk.median_modal_price}/qtl</strong>
                      </div>
                      <div>
                        <span style={{ color: '#4A6158' }}>P10 Downside: </span>
                        <strong>₹{activeResult.market_risk.p10_downside_price}/qtl</strong>
                      </div>
                      <div>
                        <span style={{ color: '#4A6158' }}>Prob. Below Break-Even: </span>
                        <strong>{((activeResult.market_risk.probability_below_break_even ?? 0) * 100).toFixed(1)}%</strong>
                      </div>
                    </div>
                  ) : (
                    <p style={{ fontSize: '14px', color: '#4A6158', margin: 0 }}>
                      Insufficient historical harvest-year observations ({activeResult.market_risk.harvest_years_observed} years available; at least 8 independent harvest years required).
                    </p>
                  )}
                </div>

                {/* What-If Simulator (Backend-backed) */}
                <div style={{ background: '#FFFFFF', borderRadius: '16px', border: '1px solid #DCE5DC', padding: '24px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
                    <h3 style={{ fontSize: '16px', fontWeight: 600, margin: 0 }}>What-If Scenario Analysis</h3>
                    {whatIfLoading && <span style={{ fontSize: '12px', color: '#2E7D32' }}>Recalculating...</span>}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#4A6158', marginBottom: '6px' }}>
                        Yield Multiplier: {yieldMult.toFixed(2)}x
                      </label>
                      <input
                        type="range"
                        min="0.5"
                        max="1.5"
                        step="0.05"
                        value={yieldMult}
                        onChange={(e) => handleWhatIfChange(Number(e.target.value), costMult, priceOverride)}
                        style={{ width: '100%' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#4A6158', marginBottom: '6px' }}>
                        Cost Multiplier: {costMult.toFixed(2)}x
                      </label>
                      <input
                        type="range"
                        min="0.5"
                        max="1.5"
                        step="0.05"
                        value={costMult}
                        onChange={(e) => handleWhatIfChange(yieldMult, Number(e.target.value), priceOverride)}
                        style={{ width: '100%' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#4A6158', marginBottom: '6px' }}>
                        Scenario Selling Price (₹/qtl)
                      </label>
                      <input
                        type="number"
                        placeholder="Optional override"
                        value={priceOverride}
                        onChange={(e) => handleWhatIfChange(yieldMult, costMult, e.target.value)}
                        style={{ width: '100%', boxSizing: 'border-box', borderRadius: '10px', border: '1px solid #CBD8CB', padding: '6px 10px', fontSize: '14px' }}
                      />
                    </div>
                  </div>
                </div>

                {/* Compare Crops */}
                <div style={{ background: '#FFFFFF', borderRadius: '16px', border: '1px solid #DCE5DC', padding: '24px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                    <h3 style={{ fontSize: '16px', fontWeight: 600, margin: 0 }}>Compare Alternative Crops</h3>
                    <button
                      type="button"
                      onClick={() => compare(selectedCompare)}
                      disabled={compareLoading}
                      style={{ padding: '8px 16px', borderRadius: '10px', background: '#15372F', color: '#FFFFFF', fontSize: '12px', fontWeight: 600, border: 'none', cursor: 'pointer', opacity: compareLoading ? 0.6 : 1 }}
                    >
                      {compareLoading ? 'Comparing...' : 'Compare Crops'}
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
                    {COMPARE_CANDIDATES.map((c) => {
                      const active = selectedCompare.includes(c);
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() =>
                            setSelectedCompare((prev) =>
                              active ? prev.filter((x) => x !== c) : [...prev, c]
                            )
                          }
                          style={{
                            padding: '4px 12px',
                            borderRadius: '999px',
                            fontSize: '12px',
                            fontWeight: 600,
                            border: active ? '1px solid #2E7D32' : '1px solid #CBD8CB',
                            background: active ? '#E8F5E9' : '#FFFFFF',
                            color: active ? '#1B5E20' : '#15372F',
                            cursor: 'pointer',
                          }}
                        >
                          {c}
                        </button>
                      );
                    })}
                  </div>
                  {comparison && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '14px' }}>
                      {[...comparison.ranked_crops, ...comparison.unranked_crops].map((item) => (
                        <div key={item.crop} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px', borderRadius: '10px', background: '#F6F8F5', border: '1px solid #E5ECE5' }}>
                          <div>
                            <span style={{ fontWeight: 600 }}>{item.crop}</span>
                            <span style={{ marginLeft: '8px', fontSize: '12px', color: '#4A6158' }}>({item.status})</span>
                          </div>
                          <div>Break-even: ₹{item.profitability.break_even_price_inr_per_quintal}/qtl</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Limitations & Provenance */}
                {activeResult.limitations.length > 0 && (
                  <div style={{ background: '#FFFFFF', borderRadius: '16px', border: '1px solid #DCE5DC', padding: '24px' }}>
                    <h3 style={{ fontSize: '14px', fontWeight: 600, margin: '0 0 8px 0' }}>Data notes</h3>
                    <ul style={{ paddingLeft: '20px', fontSize: '12px', color: '#4A6158', margin: 0 }}>
                      {activeResult.limitations.map((lim, idx) => (
                        <li key={idx} style={{ marginBottom: '4px' }}>{lim}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
