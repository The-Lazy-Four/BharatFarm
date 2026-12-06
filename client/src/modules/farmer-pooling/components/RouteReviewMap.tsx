import React, { useEffect, useRef, useState } from 'react';
import { addSatelliteLayer, loadLeaflet } from './TransportRouteMap.js';
import type { RoutePoint } from '../routePreview.service.js';

type Candidate = {
  routeId: string; geometry: { type: 'LineString'; coordinates: number[][] };
  distanceKm: number; durationSeconds: number | null; optimized?: boolean;
  orderedStops?: Array<{ latitude: number; longitude: number; displayName: string; demo?: boolean; stopOrder: number; crop?: string; quantityKg?: number }>;
};

export const RouteReviewMap: React.FC<{
  pickup: RoutePoint;
  destination: RoutePoint;
  routes: Candidate[];
  selectedRouteId: string;
}> = ({ pickup, destination, routes, selectedRouteId }) => {
  const mapElement = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void loadLeaflet().then((L) => {
      if (!active || !mapElement.current) return;
      mapRef.current?.remove();
      const map = L.map(mapElement.current, { scrollWheelZoom: true, zoomControl: true });
      mapRef.current = map;
      addSatelliteLayer(L, map);
      const bounds = L.latLngBounds([[pickup.latitude, pickup.longitude], [destination.latitude, destination.longitude]]);
      const colors = ['#168a45', '#1687d4', '#ed9415', '#9855d5'];
      const activeRoute = routes.find((route) => route.routeId === selectedRouteId);
      const activeStops = activeRoute?.orderedStops || [];
      const drawOrder = [...routes.filter((route) => route.routeId !== selectedRouteId), ...routes.filter((route) => route.routeId === selectedRouteId)];
      drawOrder.forEach((route) => {
        const index = routes.findIndex((candidate) => candidate.routeId === route.routeId);
        if (!route.geometry?.coordinates?.length) return;
        const selected = route.routeId === selectedRouteId;
        const color = route.optimized || index === 0 ? colors[0] : colors[index % colors.length];
        const layer = L.geoJSON(route.geometry, { style: { color, weight: selected ? 7 : 4, opacity: selected ? 1 : .8, dashArray: selected ? undefined : '8 7' } }).addTo(map);
        if (selected) bounds.extend(layer.getBounds());
      });
      const pickupMarker = L.circleMarker([pickup.latitude, pickup.longitude], { radius: 9, color: '#fff', weight: 3, fillColor: '#16a34a', fillOpacity: 1 }).addTo(map);
      pickupMarker.bindTooltip('Haldia · Pickup', { permanent: true, direction: 'top' });
      const destinationMarker = L.circleMarker([destination.latitude, destination.longitude], { radius: 9, color: '#fff', weight: 3, fillColor: '#dc2626', fillOpacity: 1 }).addTo(map);
      destinationMarker.bindTooltip(destination.label, { permanent: true, direction: 'top' });
      activeStops.forEach((stop) => {
        const marker = L.circleMarker([stop.latitude, stop.longitude], { radius: 10, color: '#fff', weight: 3, fillColor: '#1677d2', fillOpacity: 1 }).addTo(map);
        marker.bindTooltip(`${stop.stopOrder}. ${stop.displayName}`, { permanent: true, direction: 'right', offset: [8, 0] });
        bounds.extend([stop.latitude, stop.longitude]);
      });
      map.fitBounds(bounds, { padding: [30, 30], maxZoom: 11 });
      window.setTimeout(() => map.invalidateSize(), 80);
      setError('');
    }).catch(() => { if (active) setError('Map tiles could not be loaded.'); });
    return () => { active = false; mapRef.current?.remove(); mapRef.current = null; };
  }, [pickup, destination, routes, selectedRouteId]);

  return <div className="bf-route-review-map-wrap"><div ref={mapElement} className="bf-route-review-map" aria-label="Optimized farmer pickup route map" />{error && <div role="status" className="bf-route-review-map-error">{error}</div>}<div className="bf-route-map-legend"><span><i className="selected" /> Optimized shortest</span>{routes.length > 1 && <><span><i className="journey-alt-1" /> Alternative 1</span>{routes.length > 2 && <span><i className="journey-alt-2" /> Alternative 2</span>}{routes.length > 3 && <span><i className="journey-alt-3" /> Alternative 3</span>}</>}</div></div>;
};
