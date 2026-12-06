import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  MapPin,
  Search,
  Sprout,
  TrendingUp,
} from 'lucide-react';
import { useIsMobile } from '../../../../hooks/useIsMobile.js';
import { usePriceRisk } from '../hooks/usePriceRisk.js';
import { PriceRiskService } from '../priceRisk.service.js';
import { SmartMandiService } from '../../smart-mandi/smartMandi.service.js';
import { MarketCentricMap } from '../components/MarketCentricMap.js';

const CROP_OPTIONS = [
  { name: 'Paddy', color: '#17613B' },
  { name: 'Potato', color: '#D97706' },
  { name: 'Tomato', color: '#DC2626' },
  { name: 'Mustard', color: '#CA8A04' },
  { name: 'Brinjal', color: '#9333EA' },
  { name: 'Maize', color: '#2563EB' },
];

const SOWING_MONTHS = [
  'December 2026',
  'January 2027',
  'February 2027',
  'March 2027',
  'June 2027 (Kharif)',
  'November 2027 (Rabi)',
];

type StepId =
  | 'home'
  | 'crop'
  | 'mandi'
  | 'map'
  | 'distribution'
  | 'price'
  | 'risk'
  | 'factors'
  | 'action';

export const BeforeYouSowPage: React.FC = () => {
  const isMobile = useIsMobile();
  const {
    farms,
    farmsLoading,
    farmsError,
    analysis,
    loading: riskLoading,
    error: riskError,
    analyzeRisk,
  } = usePriceRisk() as any;

  const [step, setStep] = useState<StepId>('home');
  const [selectedCrop, setSelectedCrop] = useState('Paddy');
  const [cropSearch, setCropSearch] = useState('');
  const [sowingPeriod, setSowingPeriod] = useState('December 2026');
  const [mandiQuery, setMandiQuery] = useState('');
  const [selectedMandi, setSelectedMandi] = useState<string>('');
  const [selectedMandiId, setSelectedMandiId] = useState<string>('');
  const [availableMandis, setAvailableMandis] = useState<any[]>([]);

  useEffect(() => {
    let active = true;
    Promise.allSettled([PriceRiskService.getMarketMap(), SmartMandiService.getLivePrices(false)])
      .then(([mapRes, agmarkRes]) => {
        if (!active) return;
        const mapMarkets: any[] = mapRes.status === 'fulfilled' && Array.isArray(mapRes.value?.markets) ? mapRes.value.markets : [];
        const agRecords: any[] = agmarkRes.status === 'fulfilled' && Array.isArray(agmarkRes.value?.records) ? agmarkRes.value.records : [];

        const byKey = new Map<string, any>();
        for (const m of mapMarkets) {
          const key = `${String(m.market_name || '').trim().toLowerCase()}|${String(m.district || '').trim().toLowerCase()}`;
          byKey.set(key, { ...m, hasCoords: true });
        }
        for (const r of agRecords) {
          const market = String(r.market || '').trim();
          const district = String(r.district || '').trim();
          const state = String(r.state || 'West Bengal').trim();
          if (!market) continue;
          const key = `${market.toLowerCase()}|${district.toLowerCase()}`;
          if (!byKey.has(key)) {
            byKey.set(key, {
              mandi_id: `agmarknet::${key}`,
              market_name: market,
              district,
              state,
              hasCoords: false,
            });
          }
        }
        const merged = Array.from(byKey.values()).sort((a, b) => String(a.market_name).localeCompare(String(b.market_name)));
        setAvailableMandis(merged);
      });
    return () => { active = false; };
  }, []);

  const matchingMandis = useMemo(() => {
    const q = mandiQuery.trim().toLowerCase();
    if (!q) return availableMandis.slice(0, 10);
    return availableMandis
      .filter((m) =>
        String(m.market_name || '').toLowerCase().includes(q) ||
        String(m.district || '').toLowerCase().includes(q)
      )
      .slice(0, 15);
  }, [availableMandis, mandiQuery]);

  const filteredCrops = useMemo(() => {
    const q = cropSearch.trim().toLowerCase();
    return q ? CROP_OPTIONS.filter((c) => c.name.toLowerCase().includes(q)) : CROP_OPTIONS;
  }, [cropSearch]);

  if (farmsLoading) {
    return (
      <main style={{ minHeight: '60vh', padding: 24, display: 'grid', placeItems: 'center', color: '#173B2B' }} aria-live="polite">
        Checking your registered farms…
      </main>
    );
  }

  if (farmsError) {
    return (
      <main style={{ minHeight: '60vh', padding: 24, display: 'grid', placeItems: 'center' }}>
        <section style={{ maxWidth: 440, padding: 24, border: '1px solid #D8E4DB', borderRadius: 18, background: '#fff' }}>
          <h1 style={{ marginTop: 0, color: '#173B2B', fontSize: 22 }}>Your farms could not be loaded</h1>
          <p style={{ color: '#52665B', lineHeight: 1.5 }}>{farmsError}</p>
          <button type="button" onClick={() => window.location.reload()} style={{ minHeight: 48, padding: '0 18px', border: 0, borderRadius: 12, background: '#17613B', color: '#fff', fontWeight: 700 }}>
            Try again
          </button>
        </section>
      </main>
    );
  }

  if (farms.length === 0) {
    return (
      <main style={{ minHeight: '75vh', padding: isMobile ? '24px 18px 100px' : 32, display: 'grid', placeItems: 'center', background: '#F6F8F3' }}>
        <section style={{ maxWidth: 520, width: '100%', overflow: 'hidden', borderRadius: 22, border: '1px solid #D9E4D8', background: '#fff', boxShadow: '0 12px 36px rgba(23,59,43,.08)' }}>
          <div style={{ padding: isMobile ? 22 : 30 }}>
            <p style={{ margin: '0 0 8px', color: '#36714D', fontSize: 12, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase' }}>Before You Sow</p>
            <h1 style={{ margin: '0 0 10px', color: '#173B2B', fontSize: isMobile ? 24 : 28 }}>Register your farm to continue</h1>
            <p style={{ margin: '0 0 22px', color: '#52665B', lineHeight: 1.55 }}>
              Before You Sow uses your registered farm location and area. No sample farm is substituted.
            </p>
            <div style={{ display: 'grid', gap: 10 }}>
              <Link to="/sih/farmer-registration" style={{ minHeight: 50, display: 'grid', placeItems: 'center', borderRadius: 12, background: '#17613B', color: '#fff', textDecoration: 'none', fontWeight: 750 }}>
                Register your farm
              </Link>
              <Link to="/home" style={{ minHeight: 48, display: 'grid', placeItems: 'center', borderRadius: 12, border: '1px solid #D8E4DB', color: '#244A34', textDecoration: 'none', fontWeight: 700 }}>
                Return to Home
              </Link>
            </div>
          </div>
        </section>
      </main>
    );
  }

  const runAnalysis = async () => {
    if (!selectedMandi.trim()) return;
    if (typeof analyzeRisk === 'function') {
      await analyzeRisk({ crop: selectedCrop, mandi: selectedMandi, sowingPeriod });
    }
    setStep('map');
  };

  const cardStyle: React.CSSProperties = {
    background: '#FFFFFF',
    borderRadius: 20,
    border: '1px solid #DCE7DC',
    padding: isMobile ? 18 : 22,
    boxShadow: '0 8px 24px rgba(23, 59, 43, 0.05)',
  };

  const primaryBtnStyle: React.CSSProperties = {
    minHeight: 48,
    width: '100%',
    border: 0,
    borderRadius: 14,
    background: '#17613B',
    color: '#FFFFFF',
    fontWeight: 700,
    fontSize: 15,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    cursor: 'pointer',
  };

  return (
    <main style={{ minHeight: '100vh', background: '#F6F8F3', padding: isMobile ? '14px 14px 96px' : '24px 24px 48px' }}>
      <div style={{ maxWidth: isMobile ? 540 : 1220, margin: '0 auto', display: 'grid', gap: 18 }}>
        {/* Header */}
        <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {step !== 'home' && (
              <button
                type="button"
                aria-label="Back"
                onClick={() => setStep('home')}
                style={{ width: 42, height: 42, borderRadius: 12, border: '1px solid #DCE7DC', background: '#fff', display: 'grid', placeItems: 'center', cursor: 'pointer' }}
              >
                <ArrowLeft size={18} color="#173B2B" />
              </button>
            )}
            <div>
              <div style={{ fontSize: 12, fontWeight: 800, color: '#17613B', letterSpacing: '.06em', textTransform: 'uppercase' }}>BharatFarm</div>
              <h1 style={{ margin: 0, fontSize: isMobile ? 20 : 24, color: '#173B2B' }}>Before You Sow</h1>
            </div>
          </div>
          <span style={{ fontSize: 12, fontWeight: 700, padding: '6px 12px', borderRadius: 999, background: '#E6F2EA', color: '#17613B' }}>
            {selectedCrop} · {sowingPeriod}
          </span>
        </header>

        {/* Step-by-step Navigation Tabs */}
        <nav aria-label="Before You Sow steps" style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
          {([
            ['home', '1. Overview'],
            ['crop', '2. Crop & Period'],
            ['mandi', '3. Select Mandi'],
            ['map', '4. Map & Catchment'],
            ['risk', '5. Price & Risk'],
          ] as [StepId, string][]).map(([id, label]) => {
            const active = step === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setStep(id)}
                style={{
                  whiteSpace: 'nowrap',
                  padding: '8px 14px',
                  borderRadius: 999,
                  border: `1.5px solid ${active ? '#17613B' : '#DCE7DC'}`,
                  background: active ? '#17613B' : '#FFFFFF',
                  color: active ? '#FFFFFF' : '#173B2B',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                {label}
              </button>
            );
          })}
        </nav>

        {/* Desktop Split Layout vs Mobile Step-by-Step */}
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(380px, 460px) 1fr', gap: 18, alignItems: 'start' }}>
          {/* Left / Mobile Main Column */}
          <div style={{ display: 'grid', gap: 16 }}>
            {(step === 'home' || !isMobile) && (
              <section style={cardStyle}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#17613B', fontWeight: 800, marginBottom: 8 }}>
                  <Sprout size={18} /> Plan before you plant
                </div>
                <p style={{ margin: '0 0 14px', fontSize: 14, color: '#52665B', lineHeight: 1.5 }}>
                  Select your intended crop, expected sowing period, and a real mandi to inspect its 50 km catchment and AGMARKNET price risk.
                </p>

                <div style={{ display: 'grid', gap: 10 }}>
                  <button type="button" onClick={() => setStep('crop')} style={{ ...cardStyle, padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', textAlign: 'left' }}>
                    <div><div style={{ fontSize: 12, color: '#52665B' }}>Select Crop</div><strong style={{ color: '#173B2B' }}>{selectedCrop}</strong></div>
                    <ArrowRight size={16} color="#17613B" />
                  </button>
                  <button type="button" onClick={() => setStep('crop')} style={{ ...cardStyle, padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', textAlign: 'left' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Calendar size={16} color="#17613B" /><div><div style={{ fontSize: 12, color: '#52665B' }}>Sowing Period</div><strong style={{ color: '#173B2B' }}>{sowingPeriod}</strong></div></div>
                    <ArrowRight size={16} color="#17613B" />
                  </button>
                  <button type="button" onClick={() => setStep('mandi')} style={{ ...cardStyle, padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', textAlign: 'left' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><MapPin size={16} color="#17613B" /><div><div style={{ fontSize: 12, color: '#52665B' }}>Select Mandi</div><strong style={{ color: selectedMandi ? '#173B2B' : '#7A4C12' }}>{selectedMandi || 'Search a real mandi'}</strong></div></div>
                    <ArrowRight size={16} color="#17613B" />
                  </button>
                </div>

                <button
                  type="button"
                  disabled={!selectedMandi.trim() || riskLoading}
                  onClick={() => void runAnalysis()}
                  style={{ ...primaryBtnStyle, marginTop: 14, opacity: selectedMandi.trim() ? 1 : 0.6 }}
                >
                  {riskLoading ? 'Analyzing…' : 'View Price Risk Analysis'} <ArrowRight size={17} />
                </button>
                {!selectedMandi.trim() && (
                  <div style={{ marginTop: 6, fontSize: 12, color: '#7A4C12' }}>Select a real mandi first to run catchment & price risk analysis.</div>
                )}
              </section>
            )}

            {step === 'crop' && (
              <section style={cardStyle}>
                <h2 style={{ margin: '0 0 12px', fontSize: 18, color: '#173B2B' }}>1. Select your crop</h2>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, border: '1px solid #DCE7DC', borderRadius: 12, padding: '0 12px', height: 44, marginBottom: 12 }}>
                  <Search size={16} color="#52665B" />
                  <input value={cropSearch} onChange={(e) => setCropSearch(e.target.value)} placeholder="Search crop name…" style={{ border: 0, outline: 0, flex: 1, fontSize: 14 }} />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 16 }}>
                  {filteredCrops.map((c) => {
                    const active = selectedCrop === c.name;
                    return (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() => setSelectedCrop(c.name)}
                        style={{
                          padding: '12px 8px',
                          borderRadius: 12,
                          border: `2px solid ${active ? '#17613B' : '#DCE7DC'}`,
                          background: active ? '#E6F2EA' : '#fff',
                          color: '#173B2B',
                          fontWeight: 700,
                          fontSize: 13,
                          cursor: 'pointer',
                        }}
                      >
                        <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 99, background: c.color, marginRight: 6 }} />
                        {c.name}
                      </button>
                    );
                  })}
                </div>
                <h3 style={{ margin: '0 0 8px', fontSize: 15, color: '#173B2B' }}>2. Expected sowing period</h3>
                <select value={sowingPeriod} onChange={(e) => setSowingPeriod(e.target.value)} style={{ width: '100%', height: 44, borderRadius: 12, border: '1px solid #DCE7DC', padding: '0 12px', marginBottom: 14 }}>
                  {SOWING_MONTHS.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
                <button type="button" style={primaryBtnStyle} onClick={() => setStep('mandi')}>Next: Select Mandi <ArrowRight size={17} /></button>
              </section>
            )}

            {step === 'mandi' && (
              <section style={cardStyle}>
                <h2 style={{ margin: '0 0 12px', fontSize: 18, color: '#173B2B' }}>3. Select your mandi</h2>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, border: '1px solid #DCE7DC', borderRadius: 12, padding: '0 12px', height: 46, marginBottom: 12 }}>
                  <Search size={16} color="#52665B" />
                  <input value={mandiQuery} onChange={(e) => setMandiQuery(e.target.value)} placeholder="Search mandi or district…" style={{ border: 0, outline: 0, flex: 1, fontSize: 14 }} />
                </div>
                <div style={{ display: 'grid', gap: 8, maxHeight: 220, overflowY: 'auto', marginBottom: 12 }}>
                  {matchingMandis.length === 0 ? (
                    <div style={{ fontSize: 13, color: '#52665B' }}>No matching verified mandis found.</div>
                  ) : matchingMandis.map((m) => {
                    const isSel = selectedMandiId === m.mandi_id;
                    return (
                      <button
                        key={m.mandi_id}
                        type="button"
                        onClick={() => {
                          setSelectedMandiId(m.mandi_id);
                          setSelectedMandi(`${m.market_name} (${m.district})`);
                        }}
                        style={{
                          textAlign: 'left',
                          padding: '10px 12px',
                          borderRadius: 12,
                          border: `1.5px solid ${isSel ? '#17613B' : '#DCE7DC'}`,
                          background: isSel ? '#E6F2EA' : '#fff',
                          cursor: 'pointer',
                        }}
                      >
                        <strong style={{ color: '#173B2B', fontSize: 14 }}>{m.market_name}</strong>
                        <div style={{ fontSize: 12, color: '#52665B' }}>
                          {m.district}, {m.state} · {m.hasCoords ? 'Map-ready (verified)' : 'AGMARKNET price-data'}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  disabled={!selectedMandiId}
                  onClick={() => void runAnalysis()}
                  style={{ ...primaryBtnStyle, opacity: selectedMandiId ? 1 : 0.6 }}
                >
                  View Map & Analysis <ArrowRight size={17} />
                </button>
              </section>
            )}

            {riskError && (
              <div role="alert" style={{ ...cardStyle, color: '#A33D35', display: 'flex', alignItems: 'center', gap: 8 }}>
                <AlertTriangle size={18} /> {riskError}
              </div>
            )}

            {analysis && (
              <section style={cardStyle}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#17613B', fontWeight: 800, marginBottom: 8 }}>
                  <TrendingUp size={18} /> Price Risk Analysis
                </div>
                <div style={{ fontSize: 14, color: '#173B2B', marginBottom: 6 }}>
                  Risk Level: <strong>{analysis.riskLevel || 'Evaluated'}</strong>
                </div>
                <div style={{ fontSize: 13, color: '#52665B', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <CheckCircle2 size={15} color="#17613B" /> Evidence-based advisory using registered farm & AGMARKNET data.
                </div>
              </section>
            )}
          </div>

          {/* Right / Map Column (Always visible on Desktop, or on Map step on Mobile) */}
          {(!isMobile || step === 'map') && (
            <div style={cardStyle}>
              {selectedMandiId ? (
                <MarketCentricMap externalMandiId={selectedMandiId.startsWith('agmarknet::') ? undefined : selectedMandiId} />
              ) : (
                <div style={{ padding: 28, textAlign: 'center', color: '#52665B', fontSize: 14 }}>
                  Search and select a mandi to explore its 50 km agricultural catchment.
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </main>
  );
};
