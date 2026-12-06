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
  routeOverride?: RoutePreviewResult | null;
  demoCapacityKg?: number;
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
  routeOverride = null,
  demoCapacityKg,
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
  const [selectedJourneyId, setSelectedJourneyId] = useState('');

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
    if (routeOverride) {
      setRoute(routeOverride);
      setRouteLoading(false);
      return () => { active = false; };
    }
    if (!pickup || !destination) {
      setRouteLoading(false);
      return () => { active = false; };
    }
    setRouteLoading(true);
    void getShortestRoute(pickup, destination, demoCapacityKg ? { demoCapacityKg } : undefined)
      .then((result) => { if (active) setRoute(result); })
      .catch((routeRequestError: any) => { if (active) setRouteError(routeRequestError?.message || t('pooling.routePreview.routeError')); })
      .finally(() => { if (active) setRouteLoading(false); });
    return () => { active = false; };
  }, [pickup, destination, routeRetry, routeOverride, demoCapacityKg]);

  useEffect(() => {
    if (route?.journeyRoutes?.length) setSelectedJourneyId(route.selectedJourneyId || route.journeyRoutes[0].routeId);
  }, [route]);

  const selectedJourney = route?.journeyRoutes?.find((journey) => journey.routeId === selectedJourneyId) || route?.journeyRoutes?.[0];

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

      const bounds = L.latLngBounds([pickupPosition, destinationPosition]);
      const routes = route.journeyRoutes?.length ? route.journeyRoutes : [{ routeId: 'direct', geometry: route.geometry, optimized: true, orderedStops: [] }];
      const routeColors = ['#10A65A', '#1687D4', '#ED9415', '#9855D5'];
      const directRoute = route.alternatives?.slice().sort((a, b) => a.distanceKm - b.distanceKm)[0];
      if (directRoute?.geometry?.type === 'LineString' && directRoute.geometry.coordinates.length >= 2) {
        L.geoJSON(directRoute.geometry as any, { style: { color: '#FFFFFF', weight: 10, opacity: .82 } }).addTo(map);
        const directLine = L.geoJSON(directRoute.geometry as any, { style: { color: '#F97316', weight: 4, opacity: .95, dashArray: '5 8' } }).addTo(map);
        if (directLine.getBounds?.().isValid()) bounds.extend(directLine.getBounds());
      }
      const drawOrder = [...routes.filter((item) => item.routeId !== selectedJourney?.routeId), ...routes.filter((item) => item.routeId === selectedJourney?.routeId)];
      drawOrder.forEach((journey) => {
        if (journey.geometry?.type !== 'LineString' || journey.geometry.coordinates.length < 2) return;
        const index = routes.findIndex((candidate) => candidate.routeId === journey.routeId);
        const color = index === 0 ? routeColors[0] : routeColors[index % routeColors.length];
        const selected = journey.routeId === selectedJourney?.routeId;
        L.geoJSON(journey.geometry as any, { style: { color: '#FFFFFF', weight: selected ? 12 : 8, opacity: .9 } }).addTo(map);
        const line = L.geoJSON(journey.geometry as any, { style: { color, weight: selected ? 7 : 4, opacity: selected ? 1 : .85, dashArray: selected ? undefined : '8 7' } }).addTo(map);
        if (line.getBounds?.().isValid()) bounds.extend(line.getBounds());
      });
      selectedJourney?.orderedStops?.forEach((stop) => {
        const marker = L.circleMarker([stop.latitude, stop.longitude], { radius: 10, color: '#FFFFFF', weight: 3, fillColor: '#1677d2', fillOpacity: 1 }).addTo(map);
        marker.bindTooltip(`${stop.stopOrder}. ${stop.displayName}`, { permanent: true, direction: 'right', offset: [8, 0] });
        const popup = document.createElement('div');
        popup.textContent = `${stop.stopOrder}. ${stop.displayName}${stop.demo ? ' · DEMO FARM' : ''}${stop.quantityKg ? ` · ${Number(stop.quantityKg).toLocaleString()} kg` : ''}`;
        marker.bindPopup(popup);
        bounds.extend([stop.latitude, stop.longitude]);
      });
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
  }, [pickup, destination, route, selectedJourney]);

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
      {!loading && route && <div className="bf-route-map-legend bf-route-preview-legend"><span><i style={{ background: '#10A65A' }} />Optimized pickup route</span><span><i style={{ background: '#F97316' }} />Direct Haldia → mandi</span>{route.journeyRoutes && route.journeyRoutes.length > 1 && <span><i style={{ background: '#1687D4' }} />Pickup alternatives</span>}</div>}
      {loading && <div aria-busy="true" style={{ position: 'absolute', inset: 0, zIndex: 500, display: 'grid', placeContent: 'center', gap: 10, justifyItems: 'center', background: 'rgba(247,246,240,.86)', color: '#153C2B', fontWeight: 700 }}><style>{'@keyframes bf-route-spin { to { transform: rotate(360deg); } }'}</style><Loader2 size={28} style={{ animation: 'bf-route-spin 1s linear infinite' }} />{loadingMessage}</div>}
      {!loading && !destination && <div role="alert" style={{ position: 'absolute', inset: 16, zIndex: 500, display: 'grid', placeContent: 'center', textAlign: 'center', padding: 20, borderRadius: 14, background: 'rgba(255,255,255,.95)', color: '#A33D35' }}>{destinationError || t('pooling.routePreview.mandiUnavailable')}</div>}
      {!loading && destination && !pickup && <div role="alert" style={{ position: 'absolute', inset: 16, zIndex: 500, display: 'grid', placeContent: 'center', justifyItems: 'center', gap: 12, textAlign: 'center', padding: 24, borderRadius: 14, background: 'rgba(255,255,255,.97)', color: '#59685F', lineHeight: 1.55 }}><strong style={{ color: '#153C2B', fontSize: 18 }}>{t('pooling.routePreview.pickupUnavailableTitle')}</strong><span>{pickupError || t('pooling.routePreview.pickupUnavailableDesc')}</span><button type="button" className="bf-mobile-btn-primary" onClick={onRetryPickup} style={{ minHeight: 44 }}>{t('pooling.routePreview.retryGps')}</button></div>}
      {!loading && pickup && destination && routeError && <div role="alert" style={{ position: 'absolute', inset: 16, zIndex: 500, display: 'grid', placeContent: 'center', justifyItems: 'center', gap: 10, textAlign: 'center', padding: 20, borderRadius: 14, background: 'rgba(255,255,255,.95)', color: '#A33D35' }}>{routeError}<button type="button" className="bf-mobile-btn-secondary" onClick={() => setRouteRetry((value) => value + 1)}>{t('pooling.routePreview.retryRoute')}</button></div>}
      {mapError && <div role="alert" style={{ position: 'absolute', left: 12, right: 12, top: 12, zIndex: 600, padding: 10, borderRadius: 10, background: '#FFFFFF', color: '#A33D35', boxShadow: '0 2px 10px rgba(0,0,0,.15)' }}>{mapError}</div>}
    </div>

    <section className="bf-route-preview-footer" style={{ display: 'grid', gap: 7, padding: '8px 14px calc(8px + env(safe-area-inset-bottom))', background: '#FFFFFF', borderTop: '1px solid #DCE3D9' }}>
      {route && pickup && destination && <>
        {route.message && <div role="status" style={{ padding: '7px 10px', borderRadius: 8, background: '#FFF4D8', color: '#7A4C12', fontSize: 13 }}>{route.message}</div>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 7 }}>
          <div style={{ padding: '7px 9px', borderRadius: 9, background: '#EAF5EC' }}><small style={{ color: '#59685F' }}>{selectedJourney?.label || t('pooling.routePreview.distanceLabel')}</small><strong style={{ display: 'block', color: '#153C2B' }}>{(selectedJourney?.distanceKm ?? route.distanceKm).toFixed(2)} km{route.routeType === 'road' ? ` ${t('pooling.routePreview.byRoad')}` : ''}</strong></div>
          <div style={{ padding: '7px 9px', borderRadius: 9, background: '#EAF5EC' }}><small style={{ color: '#59685F' }}>{t('pooling.routePreview.estTimeLabel')}</small><strong style={{ display: 'block', color: '#153C2B' }}>{selectedJourney ? formatDuration(selectedJourney.durationSeconds) : route.durationSeconds === null ? t('pooling.routePreview.timeUnavailable') : formatDuration(route.durationSeconds)}</strong></div>
          {route.directDistanceKm != null && <div style={{ padding: '7px 9px', borderRadius: 9, background: '#FFF2E8' }}><small style={{ color: '#9A4B12' }}>Direct route · no pickups</small><strong style={{ display: 'block', color: '#8C3D0B' }}>{route.directDistanceKm.toFixed(2)} km</strong></div>}
          {route.journeyRoutes?.length && selectedJourney?.optimized && (() => { const nextBest = route.journeyRoutes.filter((item) => !item.optimized).sort((a, b) => a.distanceKm - b.distanceKm)[0]; return nextBest ? <div style={{ padding: '7px 9px', borderRadius: 9, background: '#EAF8F0' }}><small style={{ color: '#17613B' }}>Saved vs next pickup order</small><strong style={{ display: 'block', color: '#08713B' }}>{Math.max(0, nextBest.distanceKm - selectedJourney.distanceKm).toFixed(2)} km</strong></div> : null; })()}
        </div>
        {route.journeyRoutes && selectedJourney && <>
          <div style={{ display: 'flex', gap: 7, overflowX: 'auto', padding: '2px 0' }}>
            {route.journeyRoutes.map((journey, index) => <button key={journey.routeId} type="button" aria-pressed={journey.routeId === selectedJourney.routeId} onClick={() => setSelectedJourneyId(journey.routeId)} style={{ flex: '1 0 145px', padding: '9px 11px', border: `2px solid ${['#168a45','#1687d4','#ed9415','#9855d5'][index]}`, borderRadius: 12, background: journey.routeId === selectedJourney.routeId ? ['#eaf5ec','#edf6fc','#fff5e6','#f5effb'][index] : '#fff', color: '#173d29', textAlign: 'left' }}><strong style={{ display: 'block', fontSize: 12 }}>{journey.label}</strong><span style={{ fontSize: 11 }}>{journey.distanceKm.toFixed(2)} km · {formatDuration(journey.durationSeconds)}</span>{!journey.optimized && <small style={{ display: 'block', color: '#66756b' }}>+{journey.addedDistanceKm.toFixed(2)} km vs shortest</small>}</button>)}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, overflowX: 'auto', padding: '2px 0', color: '#17613b', fontSize: 11, fontWeight: 750, whiteSpace: 'nowrap' }}><span>HALDIA</span>{selectedJourney.orderedStops.map((stop) => <React.Fragment key={stop.id}><span>→</span><span>{stop.stopOrder}. {stop.displayName}</span></React.Fragment>)}<span>→</span><span>{destination.label.split(',')[0]}</span></div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, padding: '9px 11px', borderRadius: 11, background: '#f3f8f3', color: '#425b4a', fontSize: 12 }}><span>{route.demoFarmers} demo farmers</span><span>{route.totalCargoKg?.toLocaleString()} kg cargo</span><span>{route.capacityUtilizationPct}% vehicle capacity</span><span>{route.evaluatedPermutations} pickup orders evaluated</span>{route.directDistanceKm != null && <span>Direct mandi route: {route.directDistanceKm.toFixed(2)} km</span>}</div>
          {route.warnings?.map((warning) => <small key={warning} role="status" style={{ color: '#7a5b1a' }}>{warning}</small>)}
        </>}
        {route.alternatives?.length && <details style={{ padding: '8px 10px', border: '1px solid #e2e9e3', borderRadius: 10, color: '#425b4a', fontSize: 12 }}><summary style={{ cursor: 'pointer', fontWeight: 700 }}>Direct Haldia to mandi alternatives (without pickups)</summary>{route.alternatives.map((candidate, index) => <div key={candidate.routeId} style={{ paddingTop: 6 }}>{index === 0 ? 'Shortest direct route' : `Direct alternative ${index}`} · {candidate.distanceKm.toFixed(2)} km{candidate.durationSeconds == null ? '' : ` · ${formatDuration(candidate.durationSeconds)}`}</div>)}</details>}
        <div style={{ color: '#59685F', fontSize: 12, lineHeight: 1.45 }}>{t('pooling.routePreview.pickupLabel')} {pickup.source === 'default' ? pickup.label : `${t('pooling.routePreview.deviceGps')}${route.pickupPlaceName ? `, ${t('pooling.routePreview.near')} ${route.pickupPlaceName}` : ''}`} ({pickup.latitude.toFixed(5)}, {pickup.longitude.toFixed(5)}){pickup.accuracyMeters ? ` · ${t('pooling.routePreview.accuracy')} ±${Math.round(pickup.accuracyMeters)} m` : ''}<br />{t('pooling.routePreview.destinationLabel')} {destination.label}</div>
      </>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="bf-mobile-btn-secondary" disabled={!pickup || !mapReady || loading} onClick={() => mapInstance.current?.fitBounds(boundsRef.current, { padding: [28, 28], maxZoom: 13 })} style={{ flex: 1, minHeight: 36, padding: '5px 10px' }}><LocateFixed size={15} /> {t('pooling.routePreview.recenter')}</button>
        <button type="button" className="bf-mobile-btn-primary" onClick={onClose} style={{ flex: 1, minHeight: 36, padding: '5px 10px' }}>{t('pooling.routePreview.close')}</button>
      </div>
    </section>
  </div>;
};
