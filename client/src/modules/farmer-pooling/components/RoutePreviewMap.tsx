import React, { useEffect, useRef, useState } from 'react';
import { Loader2, LocateFixed, X } from 'lucide-react';
import { addSatelliteLayer, loadLeaflet } from './TransportRouteMap.js';
import { getShortestRoute } from '../routePreview.service.js';
import type { RoutePoint, RoutePreviewResult } from '../routePreview.service.js';
import { useLanguage } from '../../../context/LanguageContext';

interface RoutePreviewMapProps {
  pickup: RoutePoint | null;
  destination: RoutePoint | null;
  destinationLabel: string;
  pickupLoading?: boolean;
  pickupError?: string;
  destinationLoading?: boolean;
  destinationError?: string;
  onRetryPickup: () => void;
  onClose: () => void;
}

const formatDuration = (seconds: number | null) => {
  if (seconds === null) return 'Time unavailable';
  const totalMinutes = Math.max(1, Math.ceil(seconds / 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours ? `${hours} h ${minutes} min` : `${minutes} min`;
};

export const RoutePreviewMap: React.FC<RoutePreviewMapProps> = ({
  pickup,
  destination,
  destinationLabel,
  pickupLoading = false,
  pickupError = '',
  destinationLoading = false,
  destinationError = '',
  onRetryPickup,
  onClose,
}) => {
  const { t } = useLanguage();
  const mapElement = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<any>(null);
  const boundsRef = useRef<any>(null);
  const [route, setRoute] = useState<RoutePreviewResult | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState('');
  const [routeRetry, setRouteRetry] = useState(0);
  const [mapError, setMapError] = useState('');
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  useEffect(() => {
    let active = true;
    setRoute(null);
    setRouteError('');
    setMapError('');
    if (!pickup || !destination) {
      setRouteLoading(false);
      return () => { active = false; };
    }
    setRouteLoading(true);
    void getShortestRoute(pickup, destination)
      .then((result) => { if (active) setRoute(result); })
      .catch((routeRequestError: any) => { if (active) setRouteError(routeRequestError?.message || t('pooling.routePreview.routeError')); })
      .finally(() => { if (active) setRouteLoading(false); });
    return () => { active = false; };
  }, [pickup, destination, routeRetry]);

  useEffect(() => {
    let active = true;
    setMapReady(false);
    if (!pickup || !destination || !route || !mapElement.current) return;
    void loadLeaflet().then((L) => {
      if (!active || !mapElement.current) return;
      if (mapInstance.current) mapInstance.current.remove();
      const map = L.map(mapElement.current, { scrollWheelZoom: true, zoomControl: true });
      mapInstance.current = map;
      addSatelliteLayer(L, map);

      const pickupPosition = [pickup.latitude, pickup.longitude];
      const destinationPosition = [destination.latitude, destination.longitude];
      const isDefaultPickup = pickup.source === 'default';
      const pickupLabel = isDefaultPickup
        ? `Default pickup: ${pickup.label}`
        : route.pickupPlaceName ? `GPS position near ${route.pickupPlaceName}` : pickup.label;
      const pickupMarker = L.circleMarker(pickupPosition, {
        radius: 9, color: '#FFFFFF', weight: 3, fillColor: isDefaultPickup ? '#D97706' : '#16A34A', fillOpacity: 1,
      }).addTo(map);
      const pickupPopup = document.createElement('div');
      pickupPopup.textContent = `Pickup: ${pickupLabel}`;
      pickupMarker.bindPopup(pickupPopup);
      const pickupTooltip = document.createElement('span');
      pickupTooltip.textContent = `Pickup · ${pickupLabel}`;
      pickupMarker.bindTooltip(pickupTooltip, { permanent: true, direction: 'top', offset: [0, -10] });

      const destinationMarker = L.circleMarker(destinationPosition, {
        radius: 9, color: '#FFFFFF', weight: 3, fillColor: '#DC2626', fillOpacity: 1,
      }).addTo(map);
      const destinationPopup = document.createElement('div');
      destinationPopup.textContent = `Destination: ${destination.label}`;
      destinationMarker.bindPopup(destinationPopup);
      const destinationTooltip = document.createElement('span');
      destinationTooltip.textContent = `Destination · ${destination.label}`;
      destinationMarker.bindTooltip(destinationTooltip, { permanent: true, direction: 'top', offset: [0, -10] });

      const isStraight = route.routeType === 'straight-line';
      const routeStyle = { color: '#00E5FF', weight: 5, opacity: 1, dashArray: isStraight ? '9 9' : undefined };
      let routeLayer: any;
      if (route.geometry?.type === 'LineString' && Array.isArray(route.geometry.coordinates)) {
        L.geoJSON(route.geometry as any, { style: { color: '#FFFFFF', weight: 10, opacity: 0.95, dashArray: isStraight ? '9 9' : undefined } }).addTo(map);
        routeLayer = L.geoJSON(route.geometry as any, { style: routeStyle }).addTo(map);
      } else {
        L.polyline([pickupPosition, destinationPosition], { color: '#FFFFFF', weight: 10, dashArray: '9 9' }).addTo(map);
        routeLayer = L.polyline([pickupPosition, destinationPosition], routeStyle).addTo(map);
      }

      const bounds = L.latLngBounds([pickupPosition, destinationPosition]);
      if (routeLayer.getBounds?.().isValid()) bounds.extend(routeLayer.getBounds());
      boundsRef.current = bounds;
      map.fitBounds(bounds, { padding: [28, 28], maxZoom: 13 });
      setMapReady(true);
      window.setTimeout(() => map.invalidateSize(), 60);
    }).catch(() => { if (active) setMapError(t('pooling.routePreview.mapError')); });

    return () => {
      active = false;
      if (mapInstance.current) {
        mapInstance.current.remove();
        mapInstance.current = null;
        boundsRef.current = null;
      }
    };
  }, [pickup, destination, route]);

  useEffect(() => () => {
    if (mapInstance.current) {
      mapInstance.current.remove();
      mapInstance.current = null;
    }
  }, []);

  const loading = pickupLoading || destinationLoading || routeLoading;
  const loadingMessage = pickupLoading
    ? t('pooling.routePreview.waitingGps')
    : destinationLoading
      ? t('pooling.routePreview.findingMandi')
      : t('pooling.routePreview.findingRoute');

  return <div role="dialog" aria-modal="true" aria-label={t('pooling.routePreview.dialogLabel')} style={{ position: 'fixed', inset: 0, zIndex: 10000, background: '#F7F6F0', display: 'flex', flexDirection: 'column' }}>
    <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 16px', background: '#FFFFFF', borderBottom: '1px solid #DCE3D9' }}>
      <div style={{ minWidth: 0 }}>
        <strong style={{ display: 'block', color: '#153C2B', fontSize: 16 }}>{t('pooling.routePreview.routeTo')} {destinationLabel}</strong>
        <span style={{ color: '#59685F', fontSize: 12 }}>{t('pooling.routePreview.subtitle')}</span>
      </div>
      <button type="button" aria-label={t('pooling.routePreview.closeLabel')} onClick={onClose} style={{ width: 42, height: 42, flex: 'none', border: '1px solid #DCE3D9', borderRadius: 10, background: '#fff', color: '#153C2B', display: 'grid', placeItems: 'center' }}><X size={20} /></button>
    </header>

    <div style={{ position: 'relative', flex: 1, minHeight: 240, background: '#DDE7DF' }}>
      <div ref={mapElement} aria-label={t('pooling.routePreview.mapAriaLabel')} style={{ position: 'absolute', inset: 0 }} />
      {loading && <div aria-busy="true" style={{ position: 'absolute', inset: 0, zIndex: 500, display: 'grid', placeContent: 'center', gap: 10, justifyItems: 'center', background: 'rgba(247,246,240,.86)', color: '#153C2B', fontWeight: 700 }}><style>{'@keyframes bf-route-spin { to { transform: rotate(360deg); } }'}</style><Loader2 size={28} style={{ animation: 'bf-route-spin 1s linear infinite' }} />{loadingMessage}</div>}
      {!loading && !destination && <div role="alert" style={{ position: 'absolute', inset: 16, zIndex: 500, display: 'grid', placeContent: 'center', textAlign: 'center', padding: 20, borderRadius: 14, background: 'rgba(255,255,255,.95)', color: '#A33D35' }}>{destinationError || t('pooling.routePreview.mandiUnavailable')}</div>}
      {!loading && destination && !pickup && <div role="alert" style={{ position: 'absolute', inset: 16, zIndex: 500, display: 'grid', placeContent: 'center', justifyItems: 'center', gap: 12, textAlign: 'center', padding: 24, borderRadius: 14, background: 'rgba(255,255,255,.97)', color: '#59685F', lineHeight: 1.55 }}><strong style={{ color: '#153C2B', fontSize: 18 }}>{t('pooling.routePreview.pickupUnavailableTitle')}</strong><span>{pickupError || t('pooling.routePreview.pickupUnavailableDesc')}</span><button type="button" className="bf-mobile-btn-primary" onClick={onRetryPickup} style={{ minHeight: 44 }}>{t('pooling.routePreview.retryGps')}</button></div>}
      {!loading && pickup && destination && routeError && <div role="alert" style={{ position: 'absolute', inset: 16, zIndex: 500, display: 'grid', placeContent: 'center', justifyItems: 'center', gap: 10, textAlign: 'center', padding: 20, borderRadius: 14, background: 'rgba(255,255,255,.95)', color: '#A33D35' }}>{routeError}<button type="button" className="bf-mobile-btn-secondary" onClick={() => setRouteRetry((value) => value + 1)}>{t('pooling.routePreview.retryRoute')}</button></div>}
      {mapError && <div role="alert" style={{ position: 'absolute', left: 12, right: 12, top: 12, zIndex: 600, padding: 10, borderRadius: 10, background: '#FFFFFF', color: '#A33D35', boxShadow: '0 2px 10px rgba(0,0,0,.15)' }}>{mapError}</div>}
    </div>

    <section style={{ display: 'grid', gap: 10, padding: '12px 16px calc(12px + env(safe-area-inset-bottom))', background: '#FFFFFF', borderTop: '1px solid #DCE3D9' }}>
      {route && pickup && destination && <>
        {route.message && <div role="status" style={{ padding: '7px 10px', borderRadius: 8, background: '#FFF4D8', color: '#7A4C12', fontSize: 13 }}>{route.message}</div>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
          <div style={{ padding: 9, borderRadius: 9, background: '#F2F7F3' }}><small style={{ color: '#59685F' }}>{t('pooling.routePreview.distanceLabel')}</small><strong style={{ display: 'block', color: '#153C2B' }}>{route.distanceKm.toLocaleString()} km{route.routeType === 'road' ? ` ${t('pooling.routePreview.byRoad')}` : ''}</strong></div>
          <div style={{ padding: 9, borderRadius: 9, background: '#F2F7F3' }}><small style={{ color: '#59685F' }}>{t('pooling.routePreview.estTimeLabel')}</small><strong style={{ display: 'block', color: '#153C2B' }}>{route.durationSeconds === null ? t('pooling.routePreview.timeUnavailable') : formatDuration(route.durationSeconds)}</strong></div>
        </div>
        <div style={{ color: '#59685F', fontSize: 12, lineHeight: 1.45 }}>{t('pooling.routePreview.pickupLabel')} {pickup.source === 'default' ? pickup.label : `${t('pooling.routePreview.deviceGps')}${route.pickupPlaceName ? `, ${t('pooling.routePreview.near')} ${route.pickupPlaceName}` : ''}`} ({pickup.latitude.toFixed(5)}, {pickup.longitude.toFixed(5)}){pickup.accuracyMeters ? ` · ${t('pooling.routePreview.accuracy')} ±${Math.round(pickup.accuracyMeters)} m` : ''}<br />{t('pooling.routePreview.destinationLabel')} {destination.label}</div>
      </>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="bf-mobile-btn-secondary" disabled={!pickup || !mapReady || loading} onClick={() => mapInstance.current?.fitBounds(boundsRef.current, { padding: [28, 28], maxZoom: 13 })} style={{ flex: 1, minHeight: 44 }}><LocateFixed size={17} /> {t('pooling.routePreview.recenter')}</button>
        <button type="button" className="bf-mobile-btn-primary" onClick={onClose} style={{ flex: 1, minHeight: 44 }}>{t('pooling.routePreview.close')}</button>
      </div>
    </section>
  </div>;
};
