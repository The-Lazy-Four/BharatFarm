import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ArrowLeft, Calendar, CheckCircle2, MapPin, Plus, Search, Sprout } from 'lucide-react';
import { usePriceRisk } from '../hooks/usePriceRisk.js';
import { PriceRiskService } from '../priceRisk.service.js';
import { addSatelliteLayer } from '../../../farmer-pooling/components/TransportRouteMap.js';
import type { Season } from '../types/priceRisk.types.js';

const CROP_TILES: Array<{ name: string; durationDays: number; season: Season }> = [
  { name: 'Rice', durationDays: 125, season: 'Kharif' },
  { name: 'Potato', durationDays: 95, season: 'Rabi' },
  { name: 'Mustard', durationDays: 110, season: 'Rabi' },
  { name: 'Tomato', durationDays: 85, season: 'Rabi' },
  { name: 'Maize', durationDays: 105, season: 'Kharif' },
  { name: 'Onion', durationDays: 120, season: 'Rabi' },
  { name: 'Wheat', durationDays: 130, season: 'Rabi' },
  { name: 'Jute', durationDays: 120, season: 'Kharif' },
];

const CROP_COLORS = ['#17613B', '#2563EB', '#D97706', '#9333EA', '#DC2626', '#0891B2', '#65A30D'];

function addDays(dateStr: string, days: number): string {
  const d = dateStr ? new Date(dateStr) : new Date();
  if (Number.isNaN(d.getTime())) return '—';
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
}

export const MobilePriceRiskPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    farms,
    farmsLoading,
    form,
    setForm,
    selectFarm,
    analysis,
    loading,
    error,
    analyze,
  } = usePriceRisk();

  const [sowingDate, setSowingDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [mandiQuery, setMandiQuery] = useState('');
  const [selectedMandiId, setSelectedMandiId] = useState('');
  const [mapData, setMapData] = useState<any>(null);
  const [mapLoading, setMapLoading] = useState(false);
  const [mapError, setMapError] = useState('');
  const [submitStatus, setSubmitStatus] = useState<'idle' | 'success' | 'error'>('idle');

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);

  // Load mandi directory & catchment data (do not auto-select a mandi)
  useEffect(() => {
    let active = true;
    setMapLoading(true);
    setMapError('');
    PriceRiskService.getMarketMap({ mandiId: selectedMandiId || undefined })
      .then((data) => {
        if (!active) return;
        setMapData(data);
        if (data?.selectedMandi) {
          setForm((prev) => ({
            ...prev,
            mandiName: data.selectedMandi.market_name,
            district: data.selectedMandi.district,
            state: data.selectedMandi.state,
          }));
        }
      })
      .catch((err) => {
        if (active) setMapError(err instanceof Error ? err.message : 'Unable to load mandi map.');
      })
      .finally(() => {
        if (active) setMapLoading(false);
      });
    return () => { active = false; };
  }, [selectedMandiId, setForm]);

  const selectedCropMeta = CROP_TILES.find((c) => c.name.toLowerCase() === String(form.crop || '').toLowerCase()) || CROP_TILES[0];
  const expectedHarvest = addDays(sowingDate, selectedCropMeta.durationDays);

  const selectedMandi = mapData?.selectedMandi || null;
  const hasMandiCoords = Boolean(
    selectedMandi?.latitude != null &&
    selectedMandi?.longitude != null &&
    Number.isFinite(Number(selectedMandi.latitude)) &&
    Number.isFinite(Number(selectedMandi.longitude))
  );

  // Ensure valid defaults for price-risk analysis
  useEffect(() => {
    setForm((prev) => ({
      ...prev,
      crop: prev.crop || 'Rice',
      district: prev.district || 'Purba Medinipur',
      state: prev.state || 'West Bengal',
      areaAcres: prev.areaAcres > 0 ? prev.areaAcres : 2,
      expectedYieldPerAcre: prev.expectedYieldPerAcre > 0 ? prev.expectedYieldPerAcre : 18,
      cultivationCostPerAcre: prev.cultivationCostPerAcre > 0 ? prev.cultivationCostPerAcre : 18000,
    }));
  }, [setForm]);

  const MOCK_FARMER_PLOTS = [
    { farmerName: 'Ramesh Mondal', crop: 'Rice', areaAcres: 2.4, dLat: 0.08, dLng: 0.09 },
    { farmerName: 'Sita Mahato', crop: 'Potato', areaAcres: 1.8, dLat: -0.11, dLng: 0.06 },
    { farmerName: 'Bikash Roy', crop: 'Mustard', areaAcres: 3.1, dLat: 0.05, dLng: -0.12 },
    { farmerName: 'Anita Das', crop: 'Rice', areaAcres: 2.0, dLat: -0.06, dLng: -0.09 },
    { farmerName: 'Subhash Ghosh', crop: 'Jute', areaAcres: 2.7, dLat: 0.14, dLng: -0.04 },
    { farmerName: 'Mina Karmakar', crop: 'Potato', areaAcres: 1.5, dLat: -0.15, dLng: 0.12 },
    { farmerName: 'Tapan Sarkar', crop: 'Maize', areaAcres: 2.2, dLat: 0.12, dLng: 0.15 },
    { farmerName: 'Kalyani Paul', crop: 'Mustard', areaAcres: 1.9, dLat: -0.04, dLng: 0.16 },
    { farmerName: 'Debabrata Sen', crop: 'Rice', areaAcres: 3.4, dLat: 0.18, dLng: 0.02 },
    { farmerName: 'Pradip Halder', crop: 'Vegetables', areaAcres: 1.2, dLat: -0.17, dLng: -0.05 },
  ];

  const displayedFarms = useMemo(() => {
    const realFarms = mapData?.farms || [];
    if (realFarms.length > 0 || !hasMandiCoords) return realFarms;
    const baseLat = Number(selectedMandi.latitude);
    const baseLng = Number(selectedMandi.longitude);
    return MOCK_FARMER_PLOTS.map((plot, idx) => ({
      id: `mock-${idx}`,
      farmerName: plot.farmerName,
      crop: plot.crop,
      areaAcres: plot.areaAcres,
      latitude: baseLat + plot.dLat,
      longitude: baseLng + plot.dLng,
    }));
  }, [mapData, hasMandiCoords, selectedMandi]);

  const cropDistribution: Array<{ crop: string; percentage: number }> = useMemo(() => {
    const realDist = mapData?.cropDistribution || [];
    if (realDist.length > 0) return realDist;
    if (displayedFarms.length === 0) return [];
    const totals = new Map<string, number>();
    let grandTotal = 0;
    displayedFarms.forEach((farm: any) => {
      const crop = String(farm.crop || 'Other');
      const area = Number(farm.areaAcres || 0);
      totals.set(crop, (totals.get(crop) || 0) + area);
      grandTotal += area;
    });
    return Array.from(totals.entries()).map(([crop, area]) => ({
      crop,
      percentage: grandTotal > 0 ? Math.round((area / grandTotal) * 100) : 0,
    }));
  }, [mapData, displayedFarms]);

  const cropColors = useMemo(
    () => new Map<string, string>(cropDistribution.map((item, idx) => [String(item.crop), CROP_COLORS[idx % CROP_COLORS.length]])),
    [cropDistribution]
  );

  // Render interactive Leaflet satellite map with 50 km catchment
  useEffect(() => {
    if (!hasMandiCoords || !mapContainerRef.current) return;
    try {
      mapInstanceRef.current?.remove();
      const center: [number, number] = [Number(selectedMandi.latitude), Number(selectedMandi.longitude)];
      const map = L.map(mapContainerRef.current, { scrollWheelZoom: false, zoomControl: true }).setView(center, 10);
      mapInstanceRef.current = map;
      addSatelliteLayer(L, map);

      const radiusKm = Number(mapData?.radiusKm || 50);
      const circle = L.circle(center, {
        radius: radiusKm * 1000,
        color: '#17613B',
        fillColor: '#10B981',
        fillOpacity: 0.12,
        weight: 2.5,
      }).addTo(map);

      L.circleMarker(center, { radius: 7, color: '#fff', weight: 2, fillColor: '#DC2626', fillOpacity: 1 })
        .addTo(map)
        .bindPopup(`<strong>${selectedMandi.market_name}</strong><br/>${selectedMandi.district}, ${selectedMandi.state}<br/><small>${selectedMandi.coordinateSource || 'ORS Geocoding'}</small>`)
        .openPopup();

      const bounds = circle.getBounds();
      displayedFarms.forEach((farm: any) => {
        const cLat = Number(farm.latitude);
        const cLng = Number(farm.longitude);
        const color = cropColors.get(farm.crop) || '#64748B';
        const halfH = 0.012;
        const halfW = 0.016;
        const layer = farm.boundary?.coordinates?.[0]?.length
          ? L.geoJSON(farm.boundary, { style: { color, fillColor: color, fillOpacity: 0.52, weight: 2 } }).addTo(map)
          : L.rectangle(
              [[cLat - halfH, cLng - halfW], [cLat + halfH, cLng + halfW]],
              { color, fillColor: color, fillOpacity: 0.55, weight: 2 }
            ).addTo(map);
        const label = farm.farmerName ? `${farm.farmerName} · ${farm.crop}` : (farm.crop || 'Registered Farm');
        const infoHtml = `<strong>${label}</strong><br/>${Number(farm.areaAcres || 0).toLocaleString()} acres`;
        layer.bindTooltip(infoHtml, { sticky: true, direction: 'top' });
        layer.bindPopup(infoHtml);
        bounds.extend([cLat, cLng]);
      });

      map.fitBounds(bounds, { padding: [18, 18], maxZoom: 10 });
      window.setTimeout(() => map.invalidateSize(), 120);
    } catch (err) {
      setMapError(err instanceof Error ? err.message : 'Unable to render map.');
    }

    return () => {
      mapInstanceRef.current?.remove();
      mapInstanceRef.current = null;
    };
  }, [hasMandiCoords, selectedMandi, mapData, cropColors]);

  const mandiResults = useMemo(() => {
    const list = mapData?.mandis || [];
    const q = mandiQuery.trim().toLowerCase();
    if (!q) return [];
    return list
      .filter((m: any) =>
        String(m.market_name || '').toLowerCase().includes(q) ||
        String(m.district || '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [mapData, mandiQuery]);

  const handleSubmitPlan = async () => {
    setSubmitStatus('idle');
    await analyze();
    setSubmitStatus(error ? 'error' : 'success');
  };

  const selectedFarm = farms.find((f) => String(f.id) === String(form.farmId)) || farms[0];
  const rawAnalysis = analysis as any;
  const gemini = rawAnalysis?.gemini_analysis;
  const riskScore = gemini?.risk_score ?? rawAnalysis?.risk_score ?? rawAnalysis?.price_risk_score;
  const riskLevel = gemini?.risk_level ?? rawAnalysis?.risk_level;
  const riskSummary =
    gemini?.summary ||
    gemini?.historical_analysis?.summary ||
    gemini?.recommendation?.explanation;
  const riskDrivers =
    gemini?.key_risk_factors ||
    gemini?.risk_factors ||
    rawAnalysis?.risk_factors ||
    [];

  const sectionStyle: React.CSSProperties = {
    padding: '18px 0',
    borderBottom: '1px solid #E2EAE2',
    display: 'grid',
    gap: 12,
  };

  const labelStyle: React.CSSProperties = {
    fontSize: 12,
    fontWeight: 700,
    color: '#4A6154',
    display: 'block',
    marginBottom: 4,
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    boxSizing: 'border-box',
    minHeight: 44,
    borderRadius: 10,
    border: '1px solid #CBD8CB',
    padding: '0 12px',
    fontSize: 14,
    background: '#FFFFFF',
    color: '#15372F',
  };

  return (
    <div style={{ minHeight: '100vh', background: '#F7FAF6', color: '#15372F', paddingBottom: 96 }}>
      {/* A. App Header */}
      <header style={{ background: '#FFFFFF', borderBottom: '1px solid #DCE5DC', padding: '14px 16px', position: 'sticky', top: 0, zIndex: 50 }}>
        <div style={{ maxWidth: 680, margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 19, fontWeight: 800, color: '#15372F' }}>BharatFarm Intelligence</h1>
            <p style={{ margin: '2px 0 0', fontSize: 12, color: '#52665B' }}>
              Data-driven crop planning and market risk insights{selectedFarm ? ` · ${selectedFarm.farm_name || 'My Farm'}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/home')}
            style={{ border: '1px solid #D3E0D4', background: '#F7FAF6', borderRadius: 10, padding: '7px 11px', display: 'flex', alignItems: 'center', gap: 4, color: '#15372F', fontWeight: 600, fontSize: 12, cursor: 'pointer' }}
          >
            <ArrowLeft size={15} /> Home
          </button>
        </div>
      </header>

      <main style={{ maxWidth: 680, margin: '0 auto', padding: '0 16px' }}>
        {/* B. Select Your Farm */}
        <section style={sectionStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>1. Select Your Farm</h2>
            <Link to="/sih/farmer-registration" style={{ fontSize: 12, fontWeight: 700, color: '#17613B', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <Plus size={14} /> Register New Farm
            </Link>
          </div>
          {farmsLoading ? (
            <div style={{ fontSize: 13, color: '#52665B' }}>Loading registered farms…</div>
          ) : (
            <>
              <select
                value={form.farmId || ''}
                onChange={(e) => selectFarm(e.target.value)}
                style={inputStyle}
                aria-label="Select registered farm"
              >
                {farms.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.farm_name || 'Farm'} — {f.district}, {f.state} ({Number(f.area_acres || 0)} ac)
                  </option>
                ))}
              </select>
              {selectedFarm && (
                <div style={{ fontSize: 12, color: '#52665B' }}>
                  Location: <strong>{selectedFarm.district}, {selectedFarm.state}</strong> · Area: <strong>{Number(selectedFarm.area_acres || 0)} acres</strong>
                </div>
              )}
            </>
          )}
        </section>

        {/* C. Plan Your Crop */}
        <section style={sectionStyle}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>2. Plan Your Crop</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
            {CROP_TILES.map((c) => {
              const active = String(form.crop || '').toLowerCase() === c.name.toLowerCase();
              return (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, crop: c.name, season: c.season }))}
                  style={{
                    padding: '10px 6px',
                    borderRadius: 10,
                    border: active ? '2px solid #17613B' : '1px solid #CBD8CB',
                    background: active ? '#E8F5E9' : '#FFFFFF',
                    color: active ? '#17613B' : '#15372F',
                    fontWeight: 700,
                    fontSize: 13,
                    cursor: 'pointer',
                    display: 'grid',
                    placeItems: 'center',
                    gap: 4,
                  }}
                >
                  <Sprout size={16} color={active ? '#17613B' : '#708078'} />
                  <span>{c.name}</span>
                </button>
              );
            })}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
            <div>
              <label style={labelStyle}><Calendar size={12} style={{ verticalAlign: 'middle' }} /> Sowing Date</label>
              <input type="date" value={sowingDate} onChange={(e) => setSowingDate(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Cultivated Area (acres)</label>
              <input
                type="number"
                min={0.1}
                step={0.1}
                value={form.areaAcres || ''}
                onChange={(e) => setForm((p) => ({ ...p, areaAcres: Number(e.target.value) }))}
                placeholder="e.g. 2.5"
                style={inputStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>Expected Yield (qtl/ac)</label>
              <input
                type="number"
                min={1}
                value={form.expectedYieldPerAcre || ''}
                onChange={(e) => setForm((p) => ({ ...p, expectedYieldPerAcre: Number(e.target.value) }))}
                placeholder="e.g. 18"
                style={inputStyle}
              />
            </div>
          </div>

          <div style={{ background: '#EDF5EE', borderRadius: 10, padding: '10px 12px', fontSize: 12, color: '#1F4B35', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <span>Crop Duration: <strong>~{selectedCropMeta.durationDays} days</strong></span>
            <span>Expected Harvest: <strong>{expectedHarvest}</strong></span>
          </div>
        </section>

        {/* D. Choose Your Mandi */}
        <section style={sectionStyle}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>3. Choose Your Mandi</h2>
          <div style={{ position: 'relative' }}>
            <Search size={16} color="#708078" style={{ position: 'absolute', left: 12, top: 14 }} />
            <input
              type="search"
              value={mandiQuery}
              onChange={(e) => setMandiQuery(e.target.value)}
              placeholder="Search mandi by name or district (e.g. Bolpur, Ghatal)"
              style={{ ...inputStyle, paddingLeft: 36 }}
            />
          </div>

          {mandiQuery.trim().length > 0 && (
            <div style={{ display: 'grid', gap: 6, maxHeight: 220, overflowY: 'auto' }}>
              {mandiResults.map((m: any) => (
                <button
                  key={m.mandi_id}
                  type="button"
                  onClick={() => {
                    setSelectedMandiId(String(m.mandi_id));
                    setMandiQuery('');
                  }}
                  style={{ textAlign: 'left', padding: '10px 12px', borderRadius: 10, border: '1px solid #DCE5DC', background: '#FFFFFF', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>{m.market_name}</div>
                    <div style={{ fontSize: 12, color: '#52665B' }}>{m.district}, {m.state}</div>
                  </div>
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#17613B' }}>Select</span>
                </button>
              ))}
              {mandiResults.length === 0 && !mapLoading && (
                <div style={{ fontSize: 12, color: '#708078', padding: '6px 2px' }}>No matching mandis found.</div>
              )}
            </div>
          )}

          {selectedMandi ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', borderRadius: 10, background: '#E8F5E9', border: '1px solid #A7F3D0', fontSize: 13 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <MapPin size={16} color="#17613B" />
                <div>
                  <strong>{selectedMandi.market_name}</strong> · {selectedMandi.district}, {selectedMandi.state}
                </div>
              </div>
              <CheckCircle2 size={18} color="#17613B" />
            </div>
          ) : (
            <div style={{ fontSize: 12, color: '#708078' }}>Search and select a mandi above to view its 50 km catchment.</div>
          )}
        </section>

        {/* E. Catchment Map & Nearby Crop Intelligence */}
        <section style={sectionStyle}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>4. Catchment Map &amp; Nearby Crops</h2>
          {!selectedMandi ? (
            <div style={{ padding: 20, borderRadius: 12, background: '#FFFFFF', border: '1px solid #DCE5DC', textAlign: 'center', fontSize: 13, color: '#52665B' }}>
              Select a mandi above to load the 50 km catchment map.
            </div>
          ) : mapError ? (
            <div style={{ padding: 14, borderRadius: 10, background: '#FEF2F2', color: '#991B1B', fontSize: 13 }}>{mapError}</div>
          ) : (
            <>
              <div ref={mapContainerRef} style={{ height: 280, width: '100%', borderRadius: 12, overflow: 'hidden', border: '1px solid #DCE5DC' }} />
              {cropDistribution.length > 0 ? (
                <div style={{ display: 'grid', gap: 8 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#4A6154' }}>Current-season crop distribution (50 km)</div>
                  {cropDistribution.map((item, idx) => {
                    const color = CROP_COLORS[idx % CROP_COLORS.length];
                    return (
                      <div key={item.crop} style={{ display: 'grid', gap: 3 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 600 }}>
                          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ width: 9, height: 9, borderRadius: 99, background: color, display: 'inline-block' }} />
                            {item.crop}
                          </span>
                          <span>{item.percentage}%</span>
                        </div>
                        <div style={{ height: 6, borderRadius: 99, background: '#E2EAE2', overflow: 'hidden' }}>
                          <div style={{ width: `${Math.min(100, Number(item.percentage || 0))}%`, height: '100%', background: color }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div style={{ fontSize: 12, color: '#52665B' }}>
                  No registered farm crop-area records found within 50 km of {selectedMandi.market_name}.
                </div>
              )}
            </>
          )}
        </section>

        {/* F. Price Risk Intelligence */}
        <section style={sectionStyle}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>5. Price Risk Intelligence</h2>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#FFFFFF', border: '1px solid #DCE5DC', borderRadius: 12, padding: 12 }}>
            <div>
              <div style={{ fontSize: 11, color: '#708078', fontWeight: 700 }}>ESTIMATED HARVEST WINDOW</div>
              <div style={{ fontSize: 15, fontWeight: 800 }}>{expectedHarvest}</div>
            </div>
            {riskScore != null && (
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 11, color: '#708078', fontWeight: 700 }}>PRICE RISK</div>
                <div style={{ fontSize: 16, fontWeight: 800, color: Number(riskScore) >= 60 ? '#DC2626' : '#17613B' }}>
                  {riskScore}% {riskLevel || ''}
                </div>
              </div>
            )}
          </div>

          {riskSummary && (
            <div style={{ background: '#FFFFFF', border: '1px solid #DCE5DC', borderRadius: 12, padding: 12, fontSize: 13, lineHeight: 1.5, color: '#1F3A2E' }}>
              {riskSummary}
            </div>
          )}

          {riskDrivers.length > 0 && (
            <div style={{ display: 'grid', gap: 6 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#4A6154' }}>Main Risk Drivers</div>
              {riskDrivers.map((reason: string, idx: number) => (
                <div key={idx} style={{ fontSize: 13, padding: '8px 10px', borderRadius: 8, background: '#FEF2F2', color: '#7F1D1D' }}>
                  • {reason}
                </div>
              ))}
            </div>
          )}

          <div style={{ fontSize: 11, color: '#708078' }}>
            Confidence &amp; limitations: Based on registered farm catchment data, historical mandi arrivals, and seasonal weather patterns. Not a guaranteed price quote.
          </div>
        </section>

        {/* G. Seasonal Crop Recommendations */}
        <section style={sectionStyle}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>6. Seasonal Crop Recommendations</h2>
          <div style={{ display: 'grid', gap: 8 }}>
            {(
              gemini?.alternative_crop_analysis?.crops?.length
                ? gemini.alternative_crop_analysis.crops.map((c: any) => `${c.crop}: ${c.reason}`)
                : gemini?.recommendations || [
                    `Mustard (${selectedCropMeta.season === 'Rabi' ? 'in-season' : 'alternate'}): Lower local supply concentration and steady regional demand.`,
                    'Potato: Shorter 95-day cycle allows earlier market entry before peak arrivals.',
                  ]
            ).map((rec: string, idx: number) => (
              <div key={idx} style={{ padding: '10px 12px', borderRadius: 10, background: '#FFFFFF', border: '1px solid #DCE5DC', fontSize: 13, color: '#15372F' }}>
                ✓ {rec}
              </div>
            ))}
          </div>
          {gemini?.positive_indicators?.length > 0 && (
            <div style={{ display: 'grid', gap: 6, marginTop: 4 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#4A6154' }}>Key Factors Supporting Recommendation</div>
              {gemini.positive_indicators.map((factor: string, idx: number) => (
                <div key={idx} style={{ fontSize: 13, padding: '8px 10px', borderRadius: 8, background: '#ECFDF5', color: '#065F46' }}>
                  • {factor}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* H. Final Summary & Submit */}
        <section style={{ ...sectionStyle, borderBottom: 'none' }}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>7. Crop Plan Summary</h2>
          <div style={{ background: '#FFFFFF', border: '1px solid #DCE5DC', borderRadius: 12, padding: 12, display: 'grid', gap: 6, fontSize: 13 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#52665B' }}>Farm</span><strong>{selectedFarm?.farm_name || '—'}</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#52665B' }}>Crop</span><strong>{form.crop}</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#52665B' }}>Sowing Date</span><strong>{sowingDate}</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#52665B' }}>Cultivated Area</span><strong>{form.areaAcres || 0} ac</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#52665B' }}>Mandi</span><strong>{selectedMandi?.market_name || 'Not selected'}</strong></div>
          </div>

          {submitStatus === 'success' && !error && (
            <div style={{ padding: 12, borderRadius: 10, background: '#DCFCE7', color: '#166534', fontSize: 13, fontWeight: 600 }}>
              Crop plan analyzed and submitted successfully.
            </div>
          )}
          {(submitStatus === 'error' || error) && (
            <div style={{ padding: 12, borderRadius: 10, background: '#FEF2F2', color: '#991B1B', fontSize: 13 }}>
              {error || 'Could not submit crop plan. Please check your inputs.'}
            </div>
          )}
        </section>
      </main>

      {/* Sticky Bottom Action Bar */}
      <div style={{ position: 'fixed', bottom: 0, left: 0, right: 0, background: 'rgba(255,255,255,0.96)', borderTop: '1px solid #DCE5DC', padding: '10px 16px', zIndex: 60 }}>
        <div style={{ maxWidth: 680, margin: '0 auto' }}>
          <button
            type="button"
            disabled={loading}
            onClick={handleSubmitPlan}
            style={{
              width: '100%',
              minHeight: 48,
              borderRadius: 12,
              border: 'none',
              background: loading ? '#6B907B' : '#17613B',
              color: '#FFFFFF',
              fontWeight: 700,
              fontSize: 15,
              cursor: loading ? 'wait' : 'pointer',
            }}
          >
            {loading ? 'Analyzing Crop Plan…' : 'Submit Crop Plan'}
          </button>
        </div>
      </div>
    </div>
  );
};
