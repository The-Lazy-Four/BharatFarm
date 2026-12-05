import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw, Route } from 'lucide-react';
import { ApiClient } from '../../../services/apiClient.js';

interface RouteOption {
  routeId: string;
  distanceKm: number;
  durationMin: number;
  geometry: any;
}

interface RoutePreview {
  provider: string;
  objective: string;
  isGloballyOptimal: false;
  pickup: { label: string; latitude: number; longitude: number };
  destination: { label: string; latitude: number; longitude: number };
  shortestRouteId: string;
  routes: RouteOption[];
}

declare global {
  interface Window { L?: any; }
}

let leafletLoading: Promise<any> | null = null;
function loadLeaflet(): Promise<any> {
  if (window.L) return Promise.resolve(window.L);
  if (!leafletLoading) {
    const pending = new Promise((resolve, reject) => {
      if (!document.querySelector('link[data-bf-leaflet]')) {
        const css = document.createElement('link');
        css.rel = 'stylesheet'; css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; css.dataset.bfLeaflet = 'true';
        document.head.appendChild(css);
      }
      let script = document.querySelector<HTMLScriptElement>('script[data-bf-leaflet]');
      if (!script) {
        script = document.createElement('script'); script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; script.dataset.bfLeaflet = 'true';
        document.body.appendChild(script);
      }
      script.addEventListener('load', () => window.L ? resolve(window.L) : reject(new Error('Map library failed to load.')), { once: true });
      script.addEventListener('error', () => reject(new Error('Map tiles are unavailable. Check your connection and retry.')), { once: true });
    });
    leafletLoading = pending.catch((error) => { leafletLoading = null; throw error; });
  }
  return leafletLoading;
}

export const TransportRouteMap: React.FC<{ poolId: string }> = ({ poolId }) => {
  const mapElement = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<any>(null);
  const [preview, setPreview] = useState<RoutePreview | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState('');
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    ApiClient.get<RoutePreview>(`/pools/${encodeURIComponent(poolId)}/route`)
      .then((response) => {
        if (!response.success || !response.data) throw new Error(response.error?.message || 'Road route could not be loaded.');
        if (!active) return;
        setPreview(response.data);
        setSelectedRouteId((current) => response.data!.routes.some((route) => route.routeId === current) ? current : response.data!.shortestRouteId);
      })
      .catch((err: any) => { if (active) setError(err?.message || 'Road route could not be loaded.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [poolId, retry]);

  useEffect(() => {
    let active = true;
    if (!preview || !mapElement.current) return;
    void loadLeaflet().then((L) => {
      if (!active || !mapElement.current) return;
      if (mapInstance.current) { mapInstance.current.remove(); mapInstance.current = null; }
      const map = L.map(mapElement.current, { scrollWheelZoom: false, zoomControl: true });
      mapInstance.current = map;
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap contributors' }).addTo(map);
      const pickup = [preview.pickup.latitude, preview.pickup.longitude];
      const destination = [preview.destination.latitude, preview.destination.longitude];
      L.marker(pickup).addTo(map).bindPopup(`Pickup: ${preview.pickup.label}`);
      L.marker(destination).addTo(map).bindPopup(`Destination: ${preview.destination.label}`);
      const routeLayers = preview.routes.map((route) => {
        const shortest = route.routeId === preview.shortestRouteId;
        return L.geoJSON(route.geometry, { style: {
          color: route.routeId === selectedRouteId ? '#167548' : shortest ? '#72A98A' : '#8B9690',
          weight: route.routeId === selectedRouteId ? 6 : 4,
          opacity: route.routeId === selectedRouteId ? 0.95 : 0.55,
          dashArray: shortest ? undefined : '8 7',
        } }).addTo(map);
      });
      const bounds = L.latLngBounds([pickup, destination]);
      routeLayers.forEach((layer: any) => { if (layer.getBounds().isValid()) bounds.extend(layer.getBounds()); });
      map.fitBounds(bounds, { padding: [22, 22] });
    }).catch((err: any) => { if (active) setError(err?.message || 'Map could not be drawn.'); });
    return () => {
      active = false;
      if (mapInstance.current) { mapInstance.current.remove(); mapInstance.current = null; }
    };
  }, [preview, selectedRouteId]);

  return <section className="bf-mobile-card" style={{ display: 'grid', gap: 12 }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#153C2B', fontWeight: 800 }}><Route size={18} color="#246B48" /> Confirmed pickup to destination</div>
    {loading ? <div aria-busy="true" style={{ height: 270, borderRadius: 12, background: '#E7EFE4', display: 'grid', placeItems: 'center', color: '#59685F' }}>Calculating road routes…</div>
      : error ? <div role="alert" style={{ display: 'grid', gap: 10, color: '#A33D35' }}><span>{error}</span><button type="button" className="bf-mobile-btn-secondary" onClick={() => setRetry((value) => value + 1)} style={{ minHeight: 44, width: 'fit-content' }}><RefreshCw size={16} /> Retry route</button></div>
      : preview && <>
        <div ref={mapElement} aria-label="Map showing the confirmed pickup, mandi destination and road route alternatives" style={{ width: '100%', height: 300, borderRadius: 12, background: '#E7EFE4', overflow: 'hidden' }} />
        <div style={{ display: 'grid', gap: 6 }}>
          <div style={{ fontSize: 12, color: '#59685F' }}>Road routes from {preview.provider}. The chosen route is the shortest distance among routes returned by the provider; it is not a global optimum.</div>
          {preview.routes.map((route) => {
            const shortest = route.routeId === preview.shortestRouteId;
            return <button key={route.routeId} type="button" onClick={() => setSelectedRouteId(route.routeId)} aria-pressed={selectedRouteId === route.routeId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, minHeight: 48, padding: '8px 12px', borderRadius: 10, border: `1px solid ${selectedRouteId === route.routeId ? '#246B48' : '#DCE3D9'}`, background: selectedRouteId === route.routeId ? '#E7EFE4' : '#fff', textAlign: 'left' }}>
              <span style={{ color: '#153C2B', fontWeight: 700 }}>{shortest ? 'Shortest available route' : 'Alternative road route'}{shortest ? ' · ' : ' · '}{route.distanceKm.toLocaleString()} km</span>
              <span style={{ color: '#59685F', fontSize: 13 }}>~{route.durationMin} min</span>
            </button>;
          })}
        </div>
      </>}
  </section>;
};

