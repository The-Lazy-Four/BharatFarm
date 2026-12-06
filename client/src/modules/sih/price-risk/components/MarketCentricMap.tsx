import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Expand, LocateFixed, MapPin, Minimize2 } from 'lucide-react';
import { PriceRiskService } from '../priceRisk.service.js';
import { loadLeaflet } from '../../../farmer-pooling/components/TransportRouteMap.js';

const COLORS = ['#17613B', '#2563EB', '#D97706', '#9333EA', '#DC2626', '#0891B2', '#65A30D'];

export const MarketCentricMap: React.FC<{ fallbackLocation?: { latitude?: number; longitude?: number } }> = ({ fallbackLocation }) => {
  const mapElement = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<any>(null);
  const [location, setLocation] = useState(fallbackLocation || {});
  const [mapData, setMapData] = useState<any>(null);
  const [mandiId, setMandiId] = useState('');
  const [mandiSearch, setMandiSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [locating, setLocating] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (fallbackLocation?.latitude != null && fallbackLocation?.longitude != null) setLocation(fallbackLocation);
  }, [fallbackLocation?.latitude, fallbackLocation?.longitude]);
  useEffect(() => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition((position) => {
      setLocation({ latitude: position.coords.latitude, longitude: position.coords.longitude });
      setMandiId('');
      setLocating(false);
    }, () => setLocating(false), { enableHighAccuracy: false, timeout: 8000 });
  }, []);
  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    PriceRiskService.getMarketMap({ ...location, mandiId: mandiId || undefined })
      .then((data) => { if (active) { setMapData(data); if (!mandiId && data.selectedMandi) { setMandiId(String(data.selectedMandi.mandi_id)); setMandiSearch(data.selectedMandi.market_name); } } })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : 'Market map data is unavailable.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [location.latitude, location.longitude, mandiId]);

  const cropColors = useMemo(() => new Map<string, string>((mapData?.cropDistribution || []).map((item: any, index: number) => [String(item.crop), COLORS[index % COLORS.length]] as [string, string])), [mapData]);

  useEffect(() => {
    if (!mapData?.selectedMandi || !mapElement.current) return;
    let active = true;
    void loadLeaflet().then((L: any) => {
      if (!active || !mapElement.current) return;
      if (mapInstance.current) mapInstance.current.remove();
      const map = L.map(mapElement.current, { scrollWheelZoom: true, zoomControl: true });
      mapInstance.current = map;
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap contributors' }).addTo(map);
      const center: [number, number] = [Number(mapData.selectedMandi.latitude), Number(mapData.selectedMandi.longitude)];
      const catchment = L.circle(center, { radius: 50000, color: '#17613B', fillColor: '#8BC49D', fillOpacity: 0.1, weight: 3 }).addTo(map);
      L.marker(center).addTo(map).bindPopup(`<strong>${mapData.selectedMandi.market_name}</strong><br/>50 km catchment centre`).openPopup();
      const bounds = catchment.getBounds();
      if (mapData.userLocation) {
        const userPoint: [number, number] = [Number(mapData.userLocation.latitude), Number(mapData.userLocation.longitude)];
        L.circleMarker(userPoint, { radius: 7, color: '#1D4ED8', fillColor: '#60A5FA', fillOpacity: 1, weight: 2 }).addTo(map).bindPopup('Your GPS location');
        bounds.extend(userPoint);
      }
      (mapData.farms || []).forEach((farm: any) => {
        const point: [number, number] = [farm.latitude, farm.longitude];
        const color = cropColors.get(farm.crop) || '#64748B';
        if (farm.boundary?.coordinates?.[0]?.length) L.geoJSON(farm.boundary, { style: { color, fillColor: color, fillOpacity: 0.34, weight: 2 } }).addTo(map);
        else L.circleMarker(point, { radius: 6, color, fillColor: color, fillOpacity: 0.85 }).addTo(map);
        bounds.extend(point);
      });
      map.fitBounds(bounds, { padding: [24, 24], maxZoom: 10 });
      window.setTimeout(() => map.invalidateSize(), 100);
    }).catch(() => setError('Map could not be displayed.'));
    return () => { active = false; if (mapInstance.current) { mapInstance.current.remove(); mapInstance.current = null; } };
  }, [mapData, cropColors, expanded]);

  const locate = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    setError('');
    navigator.geolocation.getCurrentPosition((position) => {
      setLocation({ latitude: position.coords.latitude, longitude: position.coords.longitude });
      setMandiId('');
      setMandiSearch('');
      setLocating(false);
    }, () => { setLocating(false); setError('Could not read your GPS location. Allow location access, then try again.'); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  };

  const panelStyle: React.CSSProperties = expanded ? { position: 'fixed', inset: 12, zIndex: 1000, overflow: 'auto', background: '#F7FAF6', padding: 18 } : {};
  return <section style={{ ...panelStyle, background: '#FFFFFF', border: '1px solid #DCE5DC', borderRadius: expanded ? 16 : 18, padding: 18, display: 'grid', gap: 14, boxShadow: '0 8px 26px rgba(21,55,47,.08)' }}>
    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
      <div><div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#15372F', fontWeight: 800 }}><MapPin size={18} color="#17613B" /> Market-centred cultivation map</div><p style={{ margin: '4px 0 0', color: '#52665B', fontSize: 13 }}>Verified registered cultivation within 50 km of the selected mandi.</p></div>
      <div style={{ display: 'flex', gap: 8 }}><button type="button" onClick={locate} disabled={locating} style={{ border: '1px solid #CFE0D1', background: '#F4F9F3', color: '#17613B', borderRadius: 10, padding: '8px 10px', fontWeight: 700, display: 'inline-flex', gap: 6, alignItems: 'center' }}><LocateFixed size={15} /> {locating ? 'Locating…' : 'Nearest mandi'}</button><button type="button" aria-label={expanded ? 'Close full-screen map' : 'Open full-screen map'} onClick={() => setExpanded((value) => !value)} style={{ border: '1px solid #CFE0D1', background: '#fff', color: '#17613B', borderRadius: 10, padding: 9 }}>{expanded ? <Minimize2 size={16} /> : <Expand size={16} />}</button></div>
    </div>
    {mapData && <div><input aria-label="Search and select mandi" type="search" list="market-map-mandi-options" value={mandiSearch} placeholder="Search available mandis" onChange={(event) => { setMandiSearch(event.target.value); const match = mapData.mandis.find((m: any) => m.market_name.toLowerCase() === event.target.value.toLowerCase()); if (match) setMandiId(String(match.mandi_id)); }} onBlur={() => { const match = mapData.mandis.find((m: any) => m.market_name.toLowerCase() === mandiSearch.trim().toLowerCase()); if (match) { setMandiId(String(match.mandi_id)); setMandiSearch(match.market_name); } else setMandiSearch(mapData.mandis.find((m: any) => String(m.mandi_id) === mandiId)?.market_name || ''); }} style={{ width: '100%', minHeight: 44, border: '1px solid #CBD8CB', borderRadius: 10, padding: '0 12px', background: '#fff' }} /><datalist id="market-map-mandi-options">{mapData.mandis.map((mandi: any) => <option key={mandi.mandi_id} value={mandi.market_name}>{mandi.district}, {mandi.state}</option>)}</datalist></div>}
      {loading ? <div style={{ height: 320, display: 'grid', placeItems: 'center', background: '#F3F7F1', borderRadius: 12, color: '#52665B' }}>Loading verified cultivation…</div> : error ? <div role="alert" style={{ color: '#A33D35' }}>{error}</div> : !mapData?.selectedMandi ? <div style={{ minHeight: 180, display: 'grid', placeItems: 'center', textAlign: 'center', background: '#F3F7F1', borderRadius: 12, color: '#52665B', padding: 20 }}>Allow location access or select a verified mandi to calculate the real 50 km catchment.</div> : <>
      <div style={{ position: 'relative' }}><div ref={mapElement} style={{ height: expanded ? 'calc(100vh - 270px)' : 340, minHeight: 280, width: '100%', borderRadius: 12, overflow: 'hidden', background: '#EAF2E8' }} aria-label="Map showing nearest verified mandi and 50 kilometre catchment" /><div style={{ position: 'absolute', top: 12, left: 12, background: 'rgba(255,255,255,.94)', borderRadius: 10, padding: '10px 12px', boxShadow: '0 2px 10px rgba(0,0,0,.12)', fontSize: 12, color: '#355347' }}><strong>{mapData.selectedMandi.market_name}</strong><br />{mapData.distanceToMandiKm != null ? `${mapData.distanceToMandiKm} km from your GPS · ` : ''}50 km radius</div></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 8 }}><div style={{ background: '#F3F7F1', borderRadius: 10, padding: 10 }}><small>Registered farms</small><strong style={{ display: 'block', fontSize: 18 }}>{mapData.farmCount}</strong></div><div style={{ background: '#F3F7F1', borderRadius: 10, padding: 10 }}><small>Cultivated area</small><strong style={{ display: 'block', fontSize: 18 }}>{Number(mapData.totalCultivatedAreaAcres || 0).toLocaleString()} ac</strong></div><div style={{ background: '#F3F7F1', borderRadius: 10, padding: 10 }}><small>Boundary plots</small><strong style={{ display: 'block', fontSize: 18 }}>{mapData.polygonCount}</strong></div><div style={{ background: '#F3F7F1', borderRadius: 10, padding: 10 }}><small>Point-based plots</small><strong style={{ display: 'block', fontSize: 18 }}>{mapData.pointBasedCount}</strong></div></div>
      {mapData.cropDistribution.length > 0 ? <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', paddingTop: 2 }}>{mapData.cropDistribution.map((item: any) => <span key={item.crop} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#355347' }}><i style={{ width: 10, height: 10, borderRadius: 99, background: cropColors.get(item.crop) || '#64748B', display: 'inline-block' }} />{item.crop}: {item.percentage}%</span>)}</div> : <p style={{ margin: 0, fontSize: 13, color: '#52665B' }}>No verified farm data available in this area yet.</p>}
      <p style={{ margin: 0, fontSize: 11, color: '#708078' }}>{mapData.dataCoverage} · Updated {new Date(mapData.dataAsOf).toLocaleString()}</p>
    </>}
  </section>;
};
