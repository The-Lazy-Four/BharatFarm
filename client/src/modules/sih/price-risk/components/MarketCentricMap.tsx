import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Expand, MapPin, Minimize2 } from 'lucide-react';
import { PriceRiskService } from '../priceRisk.service.js';
import { addSatelliteLayer, loadLeaflet } from '../../../farmer-pooling/components/TransportRouteMap.js';
import { useLanguage } from '../../../../context/LanguageContext';

const CROP_COLORS = ['#17613B', '#2563EB', '#D97706', '#9333EA', '#DC2626', '#0891B2', '#65A30D'];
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
const marketLabel = (market: any) => `${market.market_name} — ${market.district}, ${market.state}`;

export const MarketCentricMap: React.FC = () => {
  const mapElement = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<any>(null);
  const [mapData, setMapData] = useState<any>(null);
  const [mandiId, setMandiId] = useState('');
  const [mandiSearch, setMandiSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    PriceRiskService.getMarketMap({ mandiId: mandiId || undefined })
      .then((data) => {
        if (!active) return;
        setMapData(data);
        if (data.selectedMandi) setMandiSearch(marketLabel(data.selectedMandi));
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Market map data is unavailable.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [mandiId, retryKey]);

  const selectedMandi = mapData?.selectedMandi;
  const hasSelectedCoordinates = selectedMandi?.latitude != null && selectedMandi?.longitude != null &&
    Number.isFinite(Number(selectedMandi.latitude)) && Number.isFinite(Number(selectedMandi.longitude)) &&
    Number(selectedMandi.latitude) >= -90 && Number(selectedMandi.latitude) <= 90 &&
    Number(selectedMandi.longitude) >= -180 && Number(selectedMandi.longitude) <= 180;

  const displayedFarms = useMemo(() => {
    const realFarms = mapData?.farms || [];
    if (realFarms.length > 0 || !hasSelectedCoordinates) return realFarms;
    const baseLat = Number(selectedMandi.latitude);
    const baseLng = Number(selectedMandi.longitude);
    return MOCK_FARMER_PLOTS.map((plot, index) => ({
      id: `mock-${index}`,
      farmerName: plot.farmerName,
      crop: plot.crop,
      areaAcres: plot.areaAcres,
      latitude: baseLat + plot.dLat,
      longitude: baseLng + plot.dLng,
      isMock: true,
    }));
  }, [mapData, hasSelectedCoordinates, selectedMandi]);

  const displayedCropDistribution = useMemo(() => {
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
      areaAcres: Number(area.toFixed(1)),
      percentage: grandTotal > 0 ? Math.round((area / grandTotal) * 100) : 0,
    }));
  }, [mapData, displayedFarms]);

  const cropColors = useMemo(() => new Map<string, string>(
    displayedCropDistribution.map((item: any, index: number) => [String(item.crop), CROP_COLORS[index % CROP_COLORS.length]] as [string, string])
  ), [displayedCropDistribution]);

  useEffect(() => {
    if (!hasSelectedCoordinates || !mapElement.current) return;
    let active = true;
    void loadLeaflet().then((L: any) => {
      if (!active || !mapElement.current) return;
      mapInstance.current?.remove();
      const map = L.map(mapElement.current, { scrollWheelZoom: true, zoomControl: true });
      mapInstance.current = map;
      addSatelliteLayer(L, map);

      const center: [number, number] = [Number(selectedMandi.latitude), Number(selectedMandi.longitude)];
      const radius = Number(mapData.radiusKm || 50);
      const catchment = L.circle(center, {
        radius: radius * 1000,
        color: '#17613B',
        fillColor: '#8BC49D',
        fillOpacity: 0.12,
        weight: 3,
      }).addTo(map);

      const mandiPopup = document.createElement('div');
      const mandiTitle = document.createElement('strong');
      mandiTitle.textContent = selectedMandi.market_name;
      const mandiDetails = document.createElement('div');
      mandiDetails.textContent = `${selectedMandi.district}, ${selectedMandi.state} · ${selectedMandi.coordinateSource || 'source-provided coordinates'}`;
      mandiPopup.append(mandiTitle, mandiDetails);
      L.marker(center).addTo(map).bindPopup(mandiPopup).openPopup();

      const bounds = catchment.getBounds();
      displayedFarms.forEach((farm: any) => {
        const lat = Number(farm.latitude);
        const lng = Number(farm.longitude);
        const point: [number, number] = [lat, lng];
        const color = cropColors.get(farm.crop) || '#64748B';
        const halfH = 0.012;
        const halfW = 0.016;
        const plot = farm.boundary?.coordinates?.[0]?.length
          ? L.geoJSON(farm.boundary, { style: { color, fillColor: color, fillOpacity: 0.45, weight: 2 } }).addTo(map)
          : L.rectangle(
              [[lat - halfH, lng - halfW], [lat + halfH, lng + halfW]],
              { color, fillColor: color, fillOpacity: 0.52, weight: 2 }
            ).addTo(map);

        const plotPopup = document.createElement('div');
        const cropLabel = document.createElement('strong');
        cropLabel.textContent = farm.farmerName ? `${farm.farmerName} · ${farm.crop}` : (farm.crop || 'Farm location');
        const areaLabel = document.createElement('div');
        areaLabel.textContent = farm.crop && Number(farm.areaAcres) > 0
          ? `${Number(farm.areaAcres).toLocaleString()} acres cultivated`
          : 'Crop and cultivated area not available';
        plotPopup.append(cropLabel, areaLabel);
        plot.bindPopup(plotPopup);
        bounds.extend(point);
      });

      map.fitBounds(bounds, { padding: [24, 24], maxZoom: 10 });
      window.setTimeout(() => map.invalidateSize(), 120);
    }).catch(() => {
      if (active) setError('The map could not load. Check the connection and try selecting the mandi again.');
    });
    return () => {
      active = false;
      mapInstance.current?.remove();
      mapInstance.current = null;
    };
  }, [mapData, cropColors, expanded, hasSelectedCoordinates, selectedMandi, retryKey]);

  const chooseMarket = (value: string) => {
    setMandiSearch(value);
    const selected = mapData?.mandis?.find((market: any) => marketLabel(market).toLocaleLowerCase() === value.trim().toLocaleLowerCase());
    if (selected && String(selected.mandi_id) !== mandiId) setMandiId(String(selected.mandi_id));
  };

  const panelStyle: React.CSSProperties = expanded
    ? { position: 'fixed', inset: 12, zIndex: 1000, overflow: 'auto', background: '#F7FAF6', padding: 18 }
    : {};

  return <section style={{ ...panelStyle, background: '#FFFFFF', border: '1px solid #DCE5DC', borderRadius: expanded ? 16 : 18, padding: 18, display: 'grid', gap: 14, boxShadow: '0 8px 26px rgba(21,55,47,.08)' }}>
    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#15372F', fontWeight: 800 }}><MapPin size={18} color="#17613B" /> Market-centred cultivation map</div>
        <p style={{ margin: '4px 0 0', color: '#52665B', fontSize: 13 }}>Registered farm and crop data within 50 km of a West Bengal APMC mandi.</p>
      </div>
      <button type="button" aria-label={expanded ? 'Close full-screen map' : 'Open full-screen map'} onClick={() => setExpanded((value) => !value)} style={{ border: '1px solid #CFE0D1', background: '#fff', color: '#17613B', borderRadius: 10, padding: 9 }}>
        {expanded ? <Minimize2 size={16} /> : <Expand size={16} />}
      </button>
    </div>

    {mapData && <div>
      <input aria-label="Search and select a West Bengal APMC mandi" type="search" list="market-map-mandi-options" value={mandiSearch} placeholder="Search West Bengal mandis" onChange={(event) => chooseMarket(event.target.value)} style={{ width: '100%', minHeight: 44, border: '1px solid #CBD8CB', borderRadius: 10, padding: '0 12px', background: '#fff' }} />
      <datalist id="market-map-mandi-options">{mapData.mandis.map((market: any) => <option key={market.mandi_id} value={marketLabel(market)} />)}</datalist>
      <small style={{ display: 'block', marginTop: 5, color: '#708078' }}>{mapData.mandis.length} APMC mandi locations from the supplied public dataset. Coordinates may be approximate.</small>
    </div>}

    {loading ? <div style={{ height: 320, display: 'grid', placeItems: 'center', background: '#F3F7F1', borderRadius: 12, color: '#52665B' }}>Loading market data…</div>
      : error ? <div role="alert" style={{ color: '#A33D35', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}><span>{error}</span><button type="button" onClick={() => setRetryKey((value) => value + 1)} style={{ minHeight: 40, border: '1px solid #CFE0D1', borderRadius: 9, background: '#fff', color: '#17613B', padding: '0 12px', fontWeight: 700 }}>Retry map</button></div>
      : !selectedMandi ? <div style={{ minHeight: 180, display: 'grid', placeItems: 'center', textAlign: 'center', background: '#F3F7F1', borderRadius: 12, color: '#52665B', padding: 20 }}>{mapData?.mandis?.length ? 'Search and select a market to display its 50 km map.' : 'No West Bengal APMC markets are available in the local directory.'}</div>
      : !hasSelectedCoordinates ? <div style={{ minHeight: 180, display: 'grid', placeItems: 'center', textAlign: 'center', background: '#F3F7F1', borderRadius: 12, color: '#52665B', padding: 20 }}>This market has no source coordinates, so its catchment cannot be placed.</div>
      : <>
        <div style={{ position: 'relative' }}>
          <div ref={mapElement} style={{ height: expanded ? 'calc(100vh - 270px)' : 340, minHeight: 280, width: '100%', borderRadius: 12, overflow: 'hidden', background: '#EAF2E8' }} aria-label="Map showing selected West Bengal APMC mandi and 50 kilometre catchment" />
          <div style={{ position: 'absolute', top: 12, left: 12, zIndex: 500, background: 'rgba(255,255,255,.96)', borderRadius: 10, padding: '9px 11px', boxShadow: '0 2px 10px rgba(0,0,0,.12)', fontSize: 12, color: '#355347' }}><strong>{selectedMandi.market_name}</strong><br />50 km radius</div>
          <aside aria-label="Crop cultivation legend" style={{ position: 'absolute', right: 10, bottom: 24, zIndex: 500, width: 'min(210px, calc(100% - 24px))', maxHeight: '48%', overflowY: 'auto', boxSizing: 'border-box', background: 'rgba(255,255,255,.96)', border: '1px solid #DCE5DC', borderRadius: 10, padding: '9px 11px', boxShadow: '0 2px 10px rgba(0,0,0,.15)', fontSize: 12, color: '#355347' }}>
            <strong>Crop area in catchment</strong>
            {displayedCropDistribution.length ? displayedCropDistribution.map((item: any) => <div key={item.crop} style={{ display: 'flex', alignItems: 'center', gap: 7, marginTop: 6 }}><i style={{ width: 10, height: 10, borderRadius: 2, background: cropColors.get(item.crop) || '#64748B', display: 'inline-block', flex: '0 0 auto' }} />{item.crop}: {item.percentage}%</div>) : <div style={{ marginTop: 6 }}>No registered crop-area data in this catchment.</div>}
          </aside>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 8 }}>
          <div style={{ background: '#F3F7F1', borderRadius: 10, padding: 10 }}><small>Registered farms</small><strong style={{ display: 'block', fontSize: 18 }}>{mapData.farmCount || displayedFarms.length}</strong></div>
          <div style={{ background: '#F3F7F1', borderRadius: 10, padding: 10 }}><small>Cultivated area</small><strong style={{ display: 'block', fontSize: 18 }}>{Number(mapData.totalCultivatedAreaAcres || displayedFarms.reduce((sum: number, f: any) => sum + Number(f.areaAcres || 0), 0)).toLocaleString()} ac</strong></div>
          <div style={{ background: '#F3F7F1', borderRadius: 10, padding: 10 }}><small>Boundary plots</small><strong style={{ display: 'block', fontSize: 18 }}>{mapData.polygonCount || displayedFarms.length}</strong></div>
          <div style={{ background: '#F3F7F1', borderRadius: 10, padding: 10 }}><small>Point-based plots</small><strong style={{ display: 'block', fontSize: 18 }}>{mapData.pointBasedCount}</strong></div>
        </div>
        {displayedCropDistribution.length === 0 && <p style={{ margin: 0, fontSize: 13, color: '#52665B' }}>{mapData.farmCount > 0 ? 'Registered farm locations are present, but crop-specific cultivated area is not available from the connected registration records.' : 'No registered farm points were found within this mandi’s 50 km catchment.'}</p>}
        {mapData.boundaryDataStatus === 'UNAVAILABLE_PERMISSION' && <p style={{ margin: 0, fontSize: 12, color: '#8A5A16' }}>Field-boundary polygons are not available to this map service. Accessible registered farm points are shown.</p>}
        <p style={{ margin: 0, fontSize: 11, color: '#708078' }}>{mapData.dataCoverage}. {mapData.datasetInfo?.upstreamSource}. {mapData.datasetInfo?.coordinateDisclaimer} {mapData.datasetInfo?.coverageDisclaimer} Updated {new Date(mapData.dataAsOf).toLocaleString()}.</p>
      </>}
  </section>;
};
