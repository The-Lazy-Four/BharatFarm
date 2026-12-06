import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePriceRisk } from '../hooks/usePriceRisk.js';
import type { Season } from '../types/priceRisk.types.js';

const SEASONS: Season[] = ['Kharif', 'Rabi', 'Zaid', 'Perennial'];
const CROP_OPTIONS = ['Rice', 'Potato', 'Mustard', 'Maize', 'Tomato', 'Onion', 'Wheat', 'Jute'];
const friendlyStatus = (value: string) => ({ DOWNLOADED: 'Available', AVAILABLE: 'Available', API_KEY_NOT_CONFIGURED: 'Updating', UNAVAILABLE: 'Not available' } as Record<string, string>)[value] || 'Updating';

export const MobilePriceRiskPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    farms,
    mandiOptions,
    farmsLoading,
    form,
    setForm,
    selectFarm,
    analysis,
    whatIfResult,
    dataStatus,
    loading,
    whatIfLoading,
    error,
    analyze,
    runWhatIfDebounced,
  } = usePriceRisk();

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [yieldMult, setYieldMult] = useState(1.0);
  const [costMult, setCostMult] = useState(1.0);
  const [priceOverride, setPriceOverride] = useState<string>('');

  const activeResult = whatIfResult || analysis;
  const hasGemini = Boolean((activeResult as any)?.gemini_analysis);
  const gemini = (activeResult as any)?.gemini_analysis;

  const handleAnalyze = async () => {
    await analyze();
    setStep(4);
  };

  const handleWhatIf = (y: number, c: number, p: string) => {
    setYieldMult(y);
    setCostMult(c);
    setPriceOverride(p);
    const parsedPrice = p.trim() ? Number(p) : null;
    runWhatIfDebounced(y, c, parsedPrice && parsedPrice > 0 ? parsedPrice : null);
  };

  return (
    <div style={{ minHeight: '100vh', background: 'linear-gradient(180deg, #EEF4EE 0%, #F7F9F6 100%)', color: '#15372F', padding: '16px 16px 96px 16px', overflowX: 'hidden' }}>
      <div style={{ maxWidth: '440px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {/* Compact Header */}
        <div style={{ background: 'linear-gradient(135deg, #12352B 0%, #1B5E20 60%, #2E7D32 100%)', color: '#FFFFFF', borderRadius: '18px', padding: '18px', boxShadow: '0 8px 20px rgba(21, 55, 47, 0.16)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#C8E6C9' }}>
              Before You Sow
            </div>
            <button
              type="button"
              onClick={() => navigate('/home')}
              style={{ padding: '5px 12px', borderRadius: '8px', fontSize: '12px', fontWeight: 600, border: '1px solid rgba(255,255,255,0.3)', background: 'rgba(255,255,255,0.14)', color: '#FFFFFF', cursor: 'pointer' }}
            >
              ← Back
            </button>
          </div>
          <h1 style={{ fontSize: '20px', fontWeight: 800, margin: '6px 0 0 0' }}>Price Risk</h1>
          <p style={{ fontSize: '12px', color: '#E8F5E9', margin: '4px 0 0 0', opacity: 0.9 }}>
            Step {step} of 4 — Check profitability &amp; sowing risk
          </p>
          <div style={{ display: 'flex', gap: '6px', marginTop: '12px' }}>
            {[1, 2, 3, 4].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStep(s as 1 | 2 | 3 | 4)}
                style={{
                  flex: 1,
                  height: '6px',
                  borderRadius: '999px',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  background: step >= s ? '#A5D6A7' : 'rgba(255,255,255,0.25)',
                }}
                aria-label={`Step ${s}`}
              />
            ))}
          </div>
        </div>

        {/* Step 1: Select Farm */}
        {step === 1 && (
          <div style={{ background: '#FFFFFF', borderRadius: '16px', border: '1px solid #DCE5DC', padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h2 style={{ fontSize: '16px', fontWeight: 600, margin: 0 }}>Step 1 — Select Your Farm</h2>
            {farmsLoading ? (
              <div style={{ height: '40px', background: '#EEF3EE', borderRadius: '10px' }} />
            ) : farms.length > 0 ? (
              <select
                value={form.farmId}
                onChange={(e) => selectFarm(e.target.value)}
                style={{ width: '100%', borderRadius: '10px', border: '1px solid #CBD8CB', padding: '10px 12px', fontSize: '14px', background: '#FFFFFF' }}
              >
                {farms.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.farm_name} ({f.district}, {f.area_acres} ac)
                  </option>
                ))}
              </select>
            ) : (
              <div style={{ padding: '12px', borderRadius: '10px', background: '#FFF8E1', border: '1px solid #FFE082', fontSize: '12px', color: '#6D4C00' }}>
                No registered farm found. Enter location below or{' '}
                <button
                  type="button"
                  onClick={() => navigate('/sih/farmer-registration')}
                  style={{ textDecoration: 'underline', fontWeight: 600, background: 'none', border: 'none', color: '#6D4C00', cursor: 'pointer', padding: 0 }}
                >
                  register a farm
                </button>.
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#4A6158', marginBottom: '4px' }}>District</label>
              <input
                type="text"
                value={form.district}
                onChange={(e) => setForm({ ...form, district: e.target.value })}
                style={{ width: '100%', boxSizing: 'border-box', borderRadius: '10px', border: '1px solid #CBD8CB', padding: '10px 12px', fontSize: '14px' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#4A6158', marginBottom: '4px' }}>Area (acres)</label>
              <input
                type="number"
                min="0.1"
                step="0.1"
                value={form.areaAcres}
                onChange={(e) => setForm({ ...form, areaAcres: Number(e.target.value) })}
                style={{ width: '100%', boxSizing: 'border-box', borderRadius: '10px', border: '1px solid #CBD8CB', padding: '10px 12px', fontSize: '14px' }}
              />
            </div>

            <button
              type="button"
              onClick={() => setStep(2)}
              style={{ width: '100%', padding: '12px', borderRadius: '12px', background: '#1B5E20', color: '#FFFFFF', fontWeight: 700, fontSize: '14px', border: 'none', cursor: 'pointer' }}
            >
              Next: Select Crop
            </button>
          </div>
        )}

        {/* Step 2: Select Crop */}
        {step === 2 && (
          <div style={{ background: '#FFFFFF', borderRadius: '16px', border: '1px solid #DCE5DC', padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div><label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#4A6158', marginBottom: '4px' }}>Mandi / Market</label><input type="search" list="mobile-price-risk-mandis" value={form.mandi} placeholder="Search available mandis" onChange={(e) => setForm({ ...form, mandi: e.target.value })} style={{ width: '100%', boxSizing: 'border-box', borderRadius: 10, border: '1px solid #CBD8CB', padding: '10px 12px', fontSize: 14 }} /><datalist id="mobile-price-risk-mandis">{mandiOptions.map((market) => <option key={market.mandi_id} value={market.market_name}>{market.district}, {market.state}</option>)}</datalist></div>
            <h2 style={{ fontSize: '16px', fontWeight: 600, margin: 0 }}>Step 2 — Select Your Crop</h2>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#4A6158', marginBottom: '4px' }}>Crop</label>
              <select
                value={form.crop}
                onChange={(e) => setForm({ ...form, crop: e.target.value })}
                style={{ width: '100%', boxSizing: 'border-box', borderRadius: '10px', border: '1px solid #CBD8CB', padding: '10px 12px', fontSize: '14px', background: '#FFFFFF' }}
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
                style={{ width: '100%', boxSizing: 'border-box', borderRadius: '10px', border: '1px solid #CBD8CB', padding: '10px 12px', fontSize: '14px', background: '#FFFFFF' }}
              >
                {SEASONS.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                onClick={() => setStep(1)}
                style={{ flex: 1, padding: '12px', borderRadius: '12px', border: '1px solid #CBD8CB', background: '#FFFFFF', fontSize: '14px', fontWeight: 600, cursor: 'pointer' }}
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                style={{ flex: 1, padding: '12px', borderRadius: '12px', background: '#1B5E20', color: '#FFFFFF', fontSize: '14px', fontWeight: 700, border: 'none', cursor: 'pointer' }}
              >
                Next: Estimates
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Enter Estimates & Analyze */}
        {step === 3 && (
          <div style={{ background: '#FFFFFF', borderRadius: '16px', border: '1px solid #DCE5DC', padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h2 style={{ fontSize: '16px', fontWeight: 600, margin: 0 }}>Step 3 — Enter Your Estimates</h2>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#4A6158', marginBottom: '4px' }}>
                Expected Yield (quintals / acre)
              </label>
              <input
                type="number"
                min="0.5"
                step="0.5"
                value={form.expectedYieldPerAcre}
                onChange={(e) => setForm({ ...form, expectedYieldPerAcre: Number(e.target.value) })}
                style={{ width: '100%', boxSizing: 'border-box', borderRadius: '10px', border: '1px solid #CBD8CB', padding: '10px 12px', fontSize: '14px' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#4A6158', marginBottom: '4px' }}>
                Cultivation Cost (₹ / acre)
              </label>
              <input
                type="number"
                min="0"
                step="500"
                value={form.cultivationCostPerAcre}
                onChange={(e) => setForm({ ...form, cultivationCostPerAcre: Number(e.target.value) })}
                style={{ width: '100%', boxSizing: 'border-box', borderRadius: '10px', border: '1px solid #CBD8CB', padding: '10px 12px', fontSize: '14px' }}
              />
            </div>
            {error && (
              <div style={{ padding: '12px', borderRadius: '10px', background: '#FEF2F2', border: '1px solid #FECACA', fontSize: '12px', color: '#B91C1C' }}>
                {error}
              </div>
            )}
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                onClick={() => setStep(2)}
                style={{ flex: 1, padding: '12px', borderRadius: '12px', border: '1px solid #CBD8CB', background: '#FFFFFF', fontSize: '14px', fontWeight: 600, cursor: 'pointer' }}
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleAnalyze}
                disabled={loading}
                style={{ flex: 1, padding: '12px', borderRadius: '12px', background: '#1B5E20', color: '#FFFFFF', fontSize: '14px', fontWeight: 700, border: 'none', cursor: 'pointer', opacity: loading ? 0.6 : 1 }}
              >
                {loading ? 'Analyzing...' : 'Analyze Risk'}
              </button>
            </div>
          </div>
        )}

        {/* Step 4: Results */}
        {step === 4 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {loading && (
              <div style={{ background: '#FFFFFF', borderRadius: '16px', border: '1px solid #DCE5DC', padding: '24px', textAlign: 'center', fontSize: '14px', color: '#4A6158' }}>
                Preparing your local market report…
              </div>
            )}

            {!loading && error && (
              <div style={{ background: '#FEF2F2', borderRadius: '16px', border: '1px solid #FECACA', padding: '16px', fontSize: '13px', color: '#B91C1C' }}>
                {error}
              </div>
            )}

            {!loading && !error && !activeResult && (
              <div style={{ background: '#FFFFFF', borderRadius: '16px', border: '1px solid #DCE5DC', padding: '24px', textAlign: 'center', fontSize: '13px', color: '#4A6158' }}>
                No analysis result yet. Tap <strong>Edit Inputs</strong> and run <strong>Analyze Risk</strong>.
              </div>
            )}

            {hasGemini && gemini && <div style={{ display: 'grid', gap: 12 }}><div style={{ background: '#FFFFFF', borderRadius: 16, border: '1px solid #DCE5DC', padding: 16 }}><div style={{ fontSize: 12, color: '#4A6158' }}>Smart Price Intelligence</div><h2 style={{ margin: '5px 0', fontSize: 20 }}>{gemini.crop} · {gemini.mandi}</h2><div style={{ fontSize: 30, fontWeight: 800 }}>{gemini.risk_score == null ? '—' : gemini.risk_score}</div><div style={{ color: '#246B48', fontWeight: 800 }}>{gemini.risk_level} · {gemini.price_direction}</div><p style={{ color: '#355347', lineHeight: 1.5 }}>{gemini.historical_analysis.summary}</p></div><div style={{ display: 'grid', gap: 12 }}>{[['Recommendation', `${gemini.recommendation.decision}: ${gemini.recommendation.explanation}`], ['Recovery outlook', `${gemini.recovery_outlook.status}: ${gemini.recovery_outlook.summary}`], ['Supply pressure', `${gemini.supply_pressure.status}: ${gemini.supply_pressure.summary}`]].map(([title, value]) => <div key={title} style={{ background: '#FFFFFF', borderRadius: 16, border: '1px solid #DCE5DC', padding: 16 }}><strong>{title}</strong><p style={{ margin: '6px 0 0', lineHeight: 1.5 }}>{value}</p></div>)}</div><div style={{ background: '#FFFFFF', borderRadius: 16, border: '1px solid #DCE5DC', padding: 16 }}><strong>Risk factors and indicators</strong><ul style={{ margin: '8px 0', paddingLeft: 20, lineHeight: 1.5 }}>{[...gemini.risk_factors, ...gemini.positive_indicators].map((item: string, index: number) => <li key={`${item}-${index}`}>{item}</li>)}</ul><small>Confidence: {gemini.confidence_level} · Period: {gemini.analysis_period}</small></div><div style={{ background: '#FFF8E1', borderRadius: 16, padding: 14, fontSize: 12, color: '#6D4C00' }}>Data limitations: {gemini.data_limitations.join(' ')}</div></div>}
            {activeResult && !hasGemini && (
              <>
                {activeResult.field_outlook && <div style={{ background: '#F0F7EF', borderRadius: '16px', border: '1px solid #CFE3CF', padding: '16px' }}><div style={{ fontSize: '11px', fontWeight: 800, color: '#246B48', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Field outlook</div><div style={{ fontSize: '16px', fontWeight: 800, color: '#15372F', marginTop: 5 }}>{activeResult.field_outlook.headline}</div><p style={{ margin: '6px 0 0', color: '#426052', lineHeight: 1.45, fontSize: 13 }}>{activeResult.field_outlook.guidance}</p></div>}
                <div style={{ background: '#FFFFFF', borderRadius: '16px', border: '1px solid #DCE5DC', padding: '16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '14px', fontWeight: 700 }}>{activeResult.crop} ({activeResult.season})</span>
                    <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '999px', background: '#E8F5E9', color: '#1B5E20', fontWeight: 600 }}>
                      {activeResult.status}
                    </span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', paddingTop: '6px' }}>
                    <div style={{ padding: '12px', borderRadius: '12px', background: '#F6F8F5' }}>
                      <div style={{ fontSize: '11px', color: '#4A6158' }}>Break-Even</div>
                      <div style={{ fontSize: '16px', fontWeight: 700 }}>
                        ₹{activeResult.profitability.break_even_price_inr_per_quintal.toLocaleString('en-IN')}/qtl
                      </div>
                    </div>
                    <div style={{ padding: '12px', borderRadius: '12px', background: '#F6F8F5' }}>
                      <div style={{ fontSize: '11px', color: '#4A6158' }}>Total Cost</div>
                      <div style={{ fontSize: '16px', fontWeight: 700 }}>
                        ₹{activeResult.profitability.total_cultivation_cost_inr.toLocaleString('en-IN')}
                      </div>
                    </div>
                  </div>
                  <div style={{ fontSize: '12px', color: '#4A6158', paddingTop: '4px' }}>
                    Empirical Risk: <strong>{activeResult.market_risk.empirical_risk_status}</strong> ({activeResult.market_risk.harvest_years_observed} harvest years)
                  </div>
                </div>

                {/* Mobile What-If */}
                <div style={{ background: '#FFFFFF', borderRadius: '16px', border: '1px solid #DCE5DC', padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '14px', fontWeight: 600 }}>What-If Scenario Analysis</span>
                    {whatIfLoading && <span style={{ fontSize: '12px', color: '#2E7D32' }}>Updating...</span>}
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', color: '#4A6158' }}>Yield: {yieldMult.toFixed(2)}x</label>
                    <input
                      type="range"
                      min="0.5"
                      max="1.5"
                      step="0.05"
                      value={yieldMult}
                      onChange={(e) => handleWhatIf(Number(e.target.value), costMult, priceOverride)}
                      style={{ width: '100%' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', color: '#4A6158' }}>Cost: {costMult.toFixed(2)}x</label>
                    <input
                      type="range"
                      min="0.5"
                      max="1.5"
                      step="0.05"
                      value={costMult}
                      onChange={(e) => handleWhatIf(yieldMult, Number(e.target.value), priceOverride)}
                      style={{ width: '100%' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', color: '#4A6158', marginBottom: '4px' }}>Scenario Price (₹/qtl)</label>
                    <input
                      type="number"
                      placeholder="Optional"
                      value={priceOverride}
                      onChange={(e) => handleWhatIf(yieldMult, costMult, e.target.value)}
                      style={{ width: '100%', boxSizing: 'border-box', borderRadius: '10px', border: '1px solid #CBD8CB', padding: '8px 10px', fontSize: '14px' }}
                    />
                  </div>
                </div>
              </>
            )}

            {dataStatus && (
              <div style={{ background: '#FFFFFF', borderRadius: '16px', border: '1px solid #DCE5DC', padding: '16px', fontSize: '12px', color: '#4A6158', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div style={{ fontWeight: 700, color: '#15372F' }}>Data Sources</div>
                <div>Weather: {friendlyStatus(dataStatus.weather.status)}</div>
                <div>Mandi: {friendlyStatus(dataStatus.mandi_prices.status)}</div>
                <div>Crop APY: {friendlyStatus(dataStatus.crop_statistics.status)}</div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setStep(1)}
              style={{ width: '100%', padding: '12px', borderRadius: '12px', border: '1px solid #CBD8CB', background: '#FFFFFF', fontSize: '14px', fontWeight: 600, cursor: 'pointer' }}
            >
              Edit Inputs
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
