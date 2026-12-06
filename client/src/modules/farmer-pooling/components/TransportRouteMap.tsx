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
export function loadLeaflet(): Promise<any> {
  if (window.L) return Promise.resolve(window.L);
  if (!leafletLoading) {
    const pending = new Promise((resolve, reject) => {
      if (!document.querySelector('link[data-bf-leaflet]')) {
        const css = document.createElement('link');
        css.rel = 'stylesheet'; css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; css.dataset.bfLeaflet = 'true';
        document.head.appendChild(css);
      }
      let script = document.querySelector<HTMLScriptElement>('script[data-bf-leaflet]');
      if (script?.dataset.bfLeafletFailed === 'true') {
        script.remove();
        script = null;
      }
      const shouldAppend = !script;
      if (!script) {
        script = document.createElement('script');
        script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
        script.dataset.bfLeaflet = 'true';
      }
      const activeScript = script;
      activeScript.addEventListener('load', () => {
        activeScript.dataset.bfLeafletLoaded = 'true';
        window.L ? resolve(window.L) : reject(new Error('Map library failed to load.'));
      }, { once: true });
      activeScript.addEventListener('error', () => {
        if (!activeScript.dataset.bfFallbackTried) {
          activeScript.dataset.bfFallbackTried = 'true';
          activeScript.src = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js';
          return;
        }
        activeScript.dataset.bfLeafletFailed = 'true';
        reject(new Error('Map library is unavailable. Check your connection and retry.'));
      }, { once: true });
      if (shouldAppend) document.body.appendChild(activeScript);
    });
    leafletLoading = pending.catch((error) => { leafletLoading = null; throw error; });
  }
  return leafletLoading;
}

export function addSatelliteLayer(L: any, map: any) {
  const imagery = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 19,
    attribution: 'Tiles © Esri',
  }).addTo(map);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 19,
    attribution: 'Place labels: Esri, Garmin, HERE, OpenStreetMap contributors, and GIS user community',
  }).addTo(map);
  return imagery;
}

export const TransportRouteMap: React.FC<{ poolId: string; onConfirmRoute?: (route: RouteOption) => void }> = ({ poolId, onConfirmRoute }) => {
  const mapElement = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<any>(null);
  const [preview, setPreview] = useState<RoutePreview | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState('');
  const [layerMode, setLayerMode] = useState<'satellite' | 'street'>('satellite');
  const [routeConfirmed, setRouteConfirmed] = useState(false);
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
      if (layerMode === 'satellite') {
        addSatelliteLayer(L, map);
      } else {
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap contributors' }).addTo(map);
      }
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
  }, [preview, selectedRouteId, layerMode]);

  const selectedRoute = preview?.routes.find((r) => r.routeId === selectedRouteId) || preview?.routes[0] || null;

  return <section className="bf-mobile-card" style={{ display: 'grid', gap: 12 }}>
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#153C2B', fontWeight: 800 }}><Route size={18} color="#246B48" /> Confirmed pickup to destination</div>
      <div style={{ display: 'flex', gap: 6 }}>
        <button type="button" onClick={() => setLayerMode('satellite')} style={{ padding: '4px 10px', borderRadius: 8, border: '1px solid #DCE3D9', background: layerMode === 'satellite' ? '#246B48' : '#fff', color: layerMode === 'satellite' ? '#fff' : '#153C2B', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>Satellite</button>
        <button type="button" onClick={() => setLayerMode('street')} style={{ padding: '4px 10px', borderRadius: 8, border: '1px solid #DCE3D9', background: layerMode === 'street' ? '#246B48' : '#fff', color: layerMode === 'street' ? '#fff' : '#153C2B', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>Street</button>
      </div>
    </div>
    {loading ? <div aria-busy="true" style={{ height: 270, borderRadius: 12, background: '#E7EFE4', display: 'grid', placeItems: 'center', color: '#59685F' }}>Calculating road routes…</div>
      : error ? <div role="alert" style={{ display: 'grid', gap: 10, color: '#A33D35' }}><span>{error}</span><button type="button" className="bf-mobile-btn-secondary" onClick={() => setRetry((value) => value + 1)} style={{ minHeight: 44, width: 'fit-content' }}><RefreshCw size={16} /> Retry route</button></div>
      : preview && <>
        <div ref={mapElement} aria-label="Satellite map showing the confirmed pickup, mandi destination and road route alternatives" style={{ width: '100%', height: 300, borderRadius: 12, background: '#E7EFE4', overflow: 'hidden' }} />
        <div style={{ display: 'grid', gap: 6 }}>
          <div style={{ fontSize: 12, color: '#59685F' }}>Road routes from {preview.provider}. Shortest available by road distance; not a global optimum.</div>
          {preview.routes.map((route) => {
            const shortest = route.routeId === preview.shortestRouteId;
            return <button key={route.routeId} type="button" onClick={() => { setSelectedRouteId(route.routeId); setRouteConfirmed(false); }} aria-pressed={selectedRouteId === route.routeId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, minHeight: 48, padding: '8px 12px', borderRadius: 10, border: `1px solid ${selectedRouteId === route.routeId ? '#246B48' : '#DCE3D9'}`, background: selectedRouteId === route.routeId ? '#E7EFE4' : '#fff', textAlign: 'left' }}>
              <span style={{ color: '#153C2B', fontWeight: 700 }}>{shortest ? 'Shortest available route' : 'Alternative road route'} · {route.distanceKm.toLocaleString()} km by road</span>
              <span style={{ color: '#59685F', fontSize: 13 }}>~{route.durationMin} min</span>
            </button>;
          })}
          {selectedRoute && (
            <button
              type="button"
              className="bf-mobile-btn-primary"
              style={{ marginTop: 6, minHeight: 44 }}
              onClick={() => {
                setRouteConfirmed(true);
                onConfirmRoute?.(selectedRoute);
              }}
            >
              {routeConfirmed ? `Route Confirmed (${selectedRoute.distanceKm} km by road)` : 'Confirm Route & Continue'}
            </button>
          )}
        </div>
      </>}
  </section>;
};

