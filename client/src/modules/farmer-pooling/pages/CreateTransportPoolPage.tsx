import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Clock3, Map as MapIcon, MapPin, Package, Route, Truck } from 'lucide-react';
import { MobilePageHeader } from '../../../components/mobile/ui/MobilePrimitives.js';
import { DesktopPageFrame } from '../../../components/layout/DesktopPageFrame.js';
import { MobileBottomNav } from '../../../components/mobile/MobileBottomNav.js';
import { CropListingDto, DriverCandidateDto, FarmerPoolingService } from '../farmerPooling.service.js';
import { MandiAutocomplete, MandiOption } from '../components/MandiAutocomplete.js';
import { RoutePreviewMap } from '../components/RoutePreviewMap.js';
import { RouteReviewMap } from '../components/RouteReviewMap.js';
import { demoDriverWorkflow } from '../demoDriverWorkflow.js';
import { getShortestRoute, resolveMandiCoordinates, RoutePoint, RoutePreviewResult } from '../routePreview.service.js';
import { useLanguage } from '../../../context/LanguageContext';

const STEP_LABELS: Array<{ key: string; fallback: string }> = [
  { key: 'pooling.createPool.stepRoute', fallback: 'Destination' },
  { key: 'pooling.createPool.stepCropLoad', fallback: 'Crop & Load' },
  { key: 'pooling.createPool.stepVehicle', fallback: 'Pickup & Schedule' },
  { key: 'pooling.createPool.stepReview', fallback: 'Review & Create' },
];
const DEFAULT_ROUTE_PICKUP: RoutePoint = {
  label: 'Haldia Pickup',
  latitude: 22.0538,
  longitude: 88.0768,
  source: 'default',
};

function getFreshPreciseLocation(): Promise<RoutePoint> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('This browser does not provide location. Open the page in a browser with location access.'));
      return;
    }

    let watchId: number | null = null;
    let timeoutId: number | null = null;
    let bestAccuracy = Number.POSITIVE_INFINITY;
    const finish = (callback: () => void) => {
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      callback();
    };

    watchId = navigator.geolocation.watchPosition(
      (position) => {
        const { latitude, longitude, accuracy } = position.coords;
        if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180) return;
        if (Number.isFinite(accuracy) && accuracy > 0) bestAccuracy = Math.min(bestAccuracy, accuracy);
        // Browsers may report a rough network estimate before a precise device fix.
        // Wait for a fresh fix within 100 m and never route from the rough estimate.
        if (Number.isFinite(accuracy) && accuracy > 0 && accuracy <= 100) {
          finish(() => resolve({ label: 'Current GPS position', latitude, longitude, accuracyMeters: accuracy, source: 'gps' }));
        }
      },
      (locationError) => {
        if (locationError.code === locationError.PERMISSION_DENIED) {
          finish(() => reject(new Error('Location permission was denied. Allow location access for this site and try again.')));
        }
      },
      { enableHighAccuracy: true, timeout: 35_000, maximumAge: 0 },
    );

    timeoutId = window.setTimeout(() => {
      const error = bestAccuracy < Number.POSITIVE_INFINITY
        ? `Chrome allowed this site to read location, but Windows returned only a rough network estimate (±${Math.round(bestAccuracy)} m). In Windows, open Settings > Privacy & security > Location and turn on Location services. Then reload and retry. If this PC has no GPS hardware, use a phone with GPS. No route was drawn.`
        : 'Chrome did not provide a GPS fix. Turn on Windows Location services, reload, and retry. If this PC has no GPS hardware, use a phone with GPS. No route was drawn.';
      finish(() => reject(new Error(error)));
    }, 35_000);
  });
}

export const CreateTransportPoolPage: React.FC = () => {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialMandi = searchParams.get('mandi') || '';
  const initialStep = Math.max(0, Math.min(3, Number(searchParams.get('step') || 0)));
  const [step, setStep] = useState(initialStep);
  const [selectedMandi, setSelectedMandi] = useState<MandiOption | null>(() =>
    initialMandi
      ? {
          id: initialMandi.trim().toLowerCase(),
          market: initialMandi.trim(),
          district: searchParams.get('district') || '',
          state: searchParams.get('state') || '',
        }
      : null
  );
  const [routePreviewOpen, setRoutePreviewOpen] = useState(false);
  const [routePickup, setRoutePickup] = useState<RoutePoint | null>(null);
  const [routePickupLoading, setRoutePickupLoading] = useState(false);
  const [routePickupError, setRoutePickupError] = useState('');
  const [routeDestination, setRouteDestination] = useState<RoutePoint | null>(null);
  const [routeDestinationLoading, setRouteDestinationLoading] = useState(false);
  const [routeDestinationError, setRouteDestinationError] = useState('');
  const [reviewRoute, setReviewRoute] = useState<RoutePreviewResult | null>(null);
  const [reviewRouteLoading, setReviewRouteLoading] = useState(false);
  const [selectedRouteId, setSelectedRouteId] = useState('');
  const [listings, setListings] = useState<CropListingDto[]>([]);
  const [listingIds, setListingIds] = useState<string[]>([]);
  const [vehicleCapacity, setVehicleCapacity] = useState('5000');
  const [vehicleType, setVehicleType] = useState('Medium truck');
  const [departureDate, setDepartureDate] = useState('');
  const [loadingListings, setLoadingListings] = useState(false);
  const [drivers, setDrivers] = useState<DriverCandidateDto[]>([]);
  const [loadingDrivers, setLoadingDrivers] = useState(false);
  const [selectedDriverIds, setSelectedDriverIds] = useState<string[]>([]);
  const [driverSearchError, setDriverSearchError] = useState('');
  const [gpsCandidate, setGpsCandidate] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [pickupSource, setPickupSource] = useState<'saved' | 'gps' | ''>('');
  const [creationNotice, setCreationNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdPoolId, setCreatedPoolId] = useState('');
  const [idempotencyKey] = useState(() => crypto.randomUUID());

  const showRoutePreview = async () => {
    if (!selectedMandi) return;
    const requestedMandi = selectedMandi;
    setRoutePreviewOpen(true);
    setRoutePickup(DEFAULT_ROUTE_PICKUP);
    setRoutePickupError('');
    setRoutePickupLoading(false);
    setRouteDestination(null);
    setRouteDestinationError('');
    setRouteDestinationLoading(true);

    const destinationTask = resolveMandiCoordinates(requestedMandi.market, requestedMandi.district, requestedMandi.state)
      .then((coordinates) => {
        const destination = {
          label: [requestedMandi.market, requestedMandi.district, requestedMandi.state].filter(Boolean).join(', '),
          ...coordinates,
        };
        setRouteDestination(destination);
        setSelectedMandi((current) => current?.id === requestedMandi.id ? { ...current, ...coordinates } : current);
      })
      .catch(() => setRouteDestinationError(t('pooling.createPool.mandiUnavailable')))
      .finally(() => setRouteDestinationLoading(false));

    await destinationTask;
  };

  useEffect(() => {
    if (step !== 3 || !selectedMandi) return;
    let active = true;
    setReviewRoute(null);
    setReviewRouteLoading(true);
    const loadRoute = async () => {
      const destination = routeDestination || {
        label: [selectedMandi.market, selectedMandi.district, selectedMandi.state].filter(Boolean).join(', '),
        ...(await resolveMandiCoordinates(selectedMandi.market, selectedMandi.district, selectedMandi.state)),
      };
      if (!routeDestination) setRouteDestination(destination);
      return getShortestRoute(DEFAULT_ROUTE_PICKUP, destination, { demoCapacityKg: Number(vehicleCapacity) });
    };
    void loadRoute().then((route) => { if (active) { setReviewRoute(route); setSelectedRouteId(route.journeyRoutes?.[0]?.routeId || route.alternatives?.[0]?.routeId || ''); } }).catch(() => { if (active) setReviewRoute(null); }).finally(() => { if (active) setReviewRouteLoading(false); });
    return () => { active = false; };
  }, [step, selectedMandi, routeDestination, vehicleCapacity]);

  const selectedRoute = reviewRoute?.journeyRoutes?.find((candidate) => candidate.routeId === selectedRouteId) || reviewRoute?.alternatives?.find((candidate) => candidate.routeId === selectedRouteId) || (reviewRoute ? {
    routeId: 'shortest', geometry: reviewRoute.geometry, distanceKm: reviewRoute.distanceKm, durationSeconds: reviewRoute.durationSeconds,
  } : null);
  const selectedJourney = reviewRoute?.journeyRoutes?.find((candidate) => candidate.routeId === selectedRouteId) || null;
  const reviewRoutes = reviewRoute?.journeyRoutes?.length ? reviewRoute.journeyRoutes : reviewRoute?.alternatives?.length ? reviewRoute.alternatives : reviewRoute ? [{ routeId: 'shortest', geometry: reviewRoute.geometry, distanceKm: reviewRoute.distanceKm, durationSeconds: reviewRoute.durationSeconds }] : [];

  useEffect(() => {
    if (step !== 1 || listings.length) return;
    let active = true;
    setLoadingListings(true);
    FarmerPoolingService.getMyListings()
      .then((data) => {
        if (!active) return;
        const eligible = data.filter((item) => {
          const st = (item.status || item.listing_status || '').toUpperCase();
          const rem = Number(item.remaining_quantity_kg ?? item.available_quantity_kg ?? item.quantity_kg ?? 0);
          return (st === 'ACTIVE' || st === 'AVAILABLE' || st === 'PARTIALLY_ALLOCATED') && rem > 0;
        });
        setListings(eligible);
      })
      .catch((err: any) => { if (active) setError(err?.message || t('pooling.createPool.listingsLoadError')); })
      .finally(() => { if (active) setLoadingListings(false); });
    return () => { active = false; };
  }, [step, listings.length]);

  const selected = useMemo(() => listings.filter((item) => listingIds.includes(item.listing_id || item.id || '')), [listings, listingIds]);
  const availableKg = selected.reduce((sum, item) => sum + Number(item.remaining_quantity_kg ?? item.quantity_kg ?? item.available_quantity_kg ?? 0), 0);
  const savedPickup = selected.find((item) => item.latitude !== undefined && item.latitude !== null
    && item.longitude !== undefined && item.longitude !== null
    && Number.isFinite(Number(item.latitude)) && Number.isFinite(Number(item.longitude)));
  useEffect(() => {
    if (savedPickup && pickupSource !== 'gps') setPickupSource('saved');
    else if (!savedPickup && pickupSource === 'saved') setPickupSource('');
  }, [savedPickup?.listing_id, savedPickup?.id, pickupSource]);

  const selectedPickup = pickupSource === 'gps' && gpsCandidate
    ? { lat: gpsCandidate.lat, lng: gpsCandidate.lng, label: 'Current GPS (confirmed)' }
    : savedPickup
      ? { lat: Number(savedPickup.latitude), lng: Number(savedPickup.longitude), label: savedPickup.pickup_location || 'Saved farm pickup' }
      : null;

  const requestCurrentGps = () => {
    if (!navigator.geolocation) {
      setDriverSearchError(t('pooling.createPool.noGpsSupport'));
      return;
    }
    setDriverSearchError('');
    navigator.geolocation.getCurrentPosition(
      (position) => setGpsCandidate({ lat: position.coords.latitude, lng: position.coords.longitude, accuracy: position.coords.accuracy }),
      (err) => setDriverSearchError(err.code === err.PERMISSION_DENIED ? t('pooling.createPool.gpsDenied') : t('pooling.createPool.gpsReadError')),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const findDrivers = async () => {
    if (!selectedPickup || availableKg <= 0) {
      setDriverSearchError(t('pooling.createPool.selectListingAndPickup'));
      return;
    }
    setLoadingDrivers(true);
    setDriverSearchError('');
    try {
      setDrivers(await FarmerPoolingService.discoverDrivers(availableKg, selectedPickup.lat, selectedPickup.lng));
    } catch (err: any) {
      setDriverSearchError(err?.message || t('pooling.createPool.driverSearchError'));
    } finally {
      setLoadingDrivers(false);
    }
  };

  const submit = async () => {
    if (!selectedMandi) {
      setError(t('pooling.createPool.selectValidMandi'));
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      if (!selectedPickup) throw new Error(t('pooling.createPool.confirmPickupFirst'));
      const result = await FarmerPoolingService.createPool({
        allocations: selected.map((item) => ({
          listing_id: item.listing_id || item.id || '',
          quantity_kg: Number(item.remaining_quantity_kg ?? item.quantity_kg ?? item.available_quantity_kg ?? 0),
        })),
        destinationMandi: selectedMandi.market,
        destinationDistrict: selectedMandi.district,
        destinationState: selectedMandi.state,
        vehicleCapacityKg: Number(vehicleCapacity),
        transportDate: departureDate,
        pickupLabel: selectedPickup.label,
        pickupLat: selectedPickup.lat,
        pickupLng: selectedPickup.lng,
        idempotencyKey,
      });
      const id = result.pool.pool_id || result.pool.id || '';
      if (!id) throw new Error(t('pooling.createPool.noPoolIdReturned'));
      setCreatedPoolId(id);
      setCreationNotice(t('pooling.createPool.poolOpenNotice'));
      const chosenDrivers = drivers.filter((driver) => selectedDriverIds.includes(driver.driverId));
      const demoDrivers = chosenDrivers.filter((driver) => demoDriverWorkflow.isDemoDriverId(driver.driverId));
      if (demoDrivers.length) {
        demoDriverWorkflow.addRequests(id, {
          commodity: selected[0]?.commodity || selected[0]?.crop_name || 'Crop',
          total_required_capacity: availableKg,
          target_mandi: selectedMandi.market,
          target_district: selectedMandi.district,
          origin_location: { latitude: selectedPickup.lat, longitude: selectedPickup.lng, pickup_label: selectedPickup.label },
        }, demoDrivers);
      }
      const realDriverIds = chosenDrivers.filter((driver) => !demoDriverWorkflow.isDemoDriverId(driver.driverId)).map((driver) => driver.driverId);
      if (realDriverIds.length) {
        try {
          const requests = await FarmerPoolingService.requestDrivers(id, realDriverIds);
          setCreationNotice(`Pool is open for farmers to find and join. ${requests.length} driver request(s) sent; driver status is pending until a driver accepts.`);
        } catch (requestError: any) {
          setCreationNotice(`Pool is open for farmers to find and join, but driver requests were not sent: ${requestError?.message || 'Please retry from the pool details.'} Driver status is pending.`);
        }
      }
      if (demoDrivers.length) setCreationNotice(`Pool is open for farmers to find and join. ${demoDrivers.length} DEMO DRIVER request(s) are pending; open each driver's demo dashboard to accept.`);
    } catch (err: any) {
      setError(err?.message || t('pooling.createPool.createError'));
    } finally {
      setSubmitting(false);
    }
  };

  if (createdPoolId) {
    return <DesktopPageFrame className="bf-transport-shell"><div className="bf-mobile-shell" style={{ minHeight: '100vh', paddingBottom: 90 }}>
      <MobilePageHeader title={t('pooling.createPool.poolCreatedTitle')} backTo="/farmer-pooling/pools" />
      <main style={{ padding: 16 }}><section className="bf-mobile-card" style={{ textAlign: 'center', padding: 24 }}>
        <CheckCircle2 size={42} color="#246B48" style={{ margin: '0 auto 12px' }} />
        <h2 style={{ margin: '0 0 8px', color: '#153C2B', fontSize: 23 }}>{t('pooling.createPool.poolReadyHeading')}</h2>
        <p style={{ color: '#59685F' }}>{t('pooling.createPool.sharePoolId')}</p>
        {creationNotice && <p role="status" style={{ padding: 12, borderRadius: 10, background: '#E7EFE4', color: '#153C2B' }}>{creationNotice}</p>}
        {import.meta.env.DEV && drivers.filter((driver) => selectedDriverIds.includes(driver.driverId) && demoDriverWorkflow.isDemoDriverId(driver.driverId)).map((driver) => <button key={driver.driverId} type="button" className="bf-mobile-btn-secondary" onClick={() => navigate(`/driver/dashboard?demoDriver=${encodeURIComponent(driver.driverId)}`)}>Open {driver.name} · DEMO DRIVER dashboard</button>)}
        <strong style={{ display: 'block', padding: 14, background: '#E7EFE4', borderRadius: 12, fontSize: 19, overflowWrap: 'anywhere' }}>{createdPoolId}</strong>
        <p style={{ fontSize: 13, color: '#59685F', lineHeight: 1.5 }}>{t('pooling.createPool.quotesNote')}</p>
        <button type="button" className="bf-mobile-btn-primary" style={{ width: '100%' }} onClick={() => navigate(`/farmer-pooling/pools/${encodeURIComponent(createdPoolId)}`)}>{t('pooling.createPool.viewPoolDetails')}</button>
      </section></main><MobileBottomNav />
    </div></DesktopPageFrame>;
  }

  const capacityKg = Number(vehicleCapacity) || 0;
  const STEP_KEYS = ['Destination', 'Crop & Load', 'Pickup & Schedule', 'Route & Review'] as const;

  return <DesktopPageFrame className="bf-transport-shell"><div className="bf-mobile-shell bf-transport-page" style={{ minHeight: '100vh', paddingBottom: 90 }}>
    <MobilePageHeader title={t('pooling.createPool.pageTitle')} subtitle={`${t('pooling.createPool.step')} ${step + 1} ${t('pooling.createPool.of')} ${STEP_KEYS.length} · ${STEP_KEYS[step]}`} backTo="/farmer-pooling/pools" />
    <main className="bf-transport-form-layout" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="bf-pool-stepper" aria-label={`${t('pooling.createPool.step')} ${step + 1} ${t('pooling.createPool.of')} 4`}>
        {STEP_KEYS.map((key, index) => <div key={key} className={index === step ? 'is-current' : index < step ? 'is-done' : ''}><span>{index + 1}</span><b>{key}</b>{index < STEP_KEYS.length - 1 && <i>→</i>}</div>)}
      </div>
      {error && <div role="alert" className="bf-mobile-card" style={{ color: '#A33D35' }}>{error}</div>}

      {step === 0 && <section className="bf-mobile-card" style={{ display: 'grid', gap: 14 }}>
        <div><MapPin color="#246B48" /><h2 style={{ margin: '5px 0', color: '#153C2B' }}>{t('pooling.createPool.whereGoing')}</h2><p style={{ margin: 0, color: '#59685F', fontSize: 14 }}>{t('pooling.createPool.chooseMandi')}</p></div>
        <MandiAutocomplete
          initialMandiName={initialMandi}
          selectedMandi={selectedMandi}
          onSelect={(mandi) => {
            setSelectedMandi(mandi);
            setRouteDestination(null);
            setReviewRoute(null);
            if (!mandi) {
              setRoutePreviewOpen(false);
              setRoutePickup(null);
              setRouteDestination(null);
            }
          }}
        />
        {selectedMandi && <button type="button" className="bf-mobile-btn-secondary" onClick={() => void showRoutePreview()} style={{ minHeight: 44, color: '#246B48', borderColor: '#A8C7B1' }}><MapIcon size={17} /> {t('pooling.createPool.openInMap')}</button>}
        <label style={{ display: 'grid', gap: 6, fontWeight: 700, color: '#153C2B' }}>{t('pooling.createPool.departureDateLabel')}
          <input type="date" min={new Date().toLocaleDateString('en-CA')} value={departureDate} onChange={(event) => setDepartureDate(event.target.value)} style={{ height: 46, padding: '0 12px', borderRadius: 10, border: '1px solid #DCE3D9' }} />
        </label>
        <div style={{ color: '#59685F', fontSize: 13 }}>{t('pooling.createPool.expectedDeparture')}</div>
        <div style={{ padding: 12, background: '#F7EDD8', borderRadius: 12, color: '#7A4C12', fontSize: 13, lineHeight: 1.4 }}>{t('pooling.createPool.pickupHint')}</div>
        <button type="button" className="bf-mobile-btn-primary" disabled={!selectedMandi} onClick={() => setStep(1)}>{t('pooling.createPool.chooseListings')} <ArrowRight size={17} /></button>
      </section>}

      {step === 1 && <section className="bf-mobile-card" style={{ display: 'grid', gap: 12 }}>
        <div><Package color="#246B48" /><h2 style={{ margin: '5px 0', color: '#153C2B' }}>{t('pooling.createPool.addHarvest')}</h2><p style={{ margin: 0, color: '#59685F', fontSize: 14 }}>{t('pooling.createPool.selectListingsDesc')}</p></div>
        {loadingListings ? <p>{t('pooling.createPool.loadingListings')}</p> : listings.length === 0 ? <div style={{ padding: 14, background: '#F0EEE5', borderRadius: 12 }}><p style={{ marginTop: 0 }}>{t('pooling.createPool.noListingsFound')}</p><button type="button" className="bf-mobile-btn-secondary" onClick={() => navigate(`/farmer/listings?returnTo=create-pool&mandi=${encodeURIComponent(selectedMandi?.market || '')}&district=${encodeURIComponent(selectedMandi?.district || '')}&state=${encodeURIComponent(selectedMandi?.state || '')}`)}>{t('pooling.createPool.createListingBtn')}</button></div> : listings.map((item) => {
          const id = item.listing_id || item.id || '';
          const active = listingIds.includes(id);
          return <label key={id} style={{ display: 'flex', gap: 11, alignItems: 'center', padding: 12, borderRadius: 13, border: `1px solid ${active ? '#246B48' : '#DCE3D9'}`, background: active ? '#E7EFE4' : '#FFFDF8' }}><input type="checkbox" checked={active} onChange={(event) => {
            if (event.target.checked) {
              const selectedCrop = selected[0]?.commodity || selected[0]?.crop_name;
              const listingCrop = item.commodity || item.crop_name;
              if (selectedCrop && listingCrop && selectedCrop.toLocaleLowerCase() !== listingCrop.toLocaleLowerCase()) {
                setError(t('pooling.createPool.oneCropError'));
                return;
              }
              setError('');
              setListingIds((current) => [...current, id]);
            } else {
              setListingIds((current) => current.filter((value) => value !== id));
              setError('');
            }
          }} /><span><strong>{item.commodity || item.crop_name || 'Crop'}</strong><br /><small style={{ color: '#59685F' }}>{Number(item.remaining_quantity_kg ?? item.quantity_kg ?? item.available_quantity_kg ?? 0).toLocaleString()} kg · {item.pickup_location || t('pooling.createPool.farmPickup')}</small></span></label>;
        })}
        {availableKg > 0 && <div style={{ fontSize: 14, color: '#59685F' }}>{t('pooling.createPool.selectedLoad')} <strong style={{ color: '#153C2B' }}>{availableKg.toLocaleString()} kg</strong></div>}
        {listings.length > 0 && (
          <button
            type="button"
            className="bf-mobile-btn-secondary"
            onClick={() =>
              navigate(
                `/farmer/listings?returnTo=create-pool&mandi=${encodeURIComponent(selectedMandi?.market || '')}&district=${encodeURIComponent(selectedMandi?.district || '')}&state=${encodeURIComponent(selectedMandi?.state || '')}`
              )
            }
          >
            {t('pooling.createPool.addNewListing')}
          </button>
        )}
        <div style={{ display: 'flex', gap: 9 }}><button type="button" className="bf-mobile-btn-secondary" onClick={() => setStep(0)}>{t('pooling.createPool.back')}</button><button type="button" className="bf-mobile-btn-primary" disabled={!listingIds.length} onClick={() => setStep(2)}>{t('pooling.createPool.next')} <ArrowRight size={17} /></button></div>
      </section>}

      {step === 2 && <section className="bf-mobile-card" style={{ display: 'grid', gap: 14 }}>
        <div><Truck color="#246B48" /><h2 style={{ margin: '5px 0', color: '#153C2B' }}>{t('pooling.createPool.vehicleDriverTitle')}</h2><p style={{ margin: 0, color: '#59685F', fontSize: 14 }}>{t('pooling.createPool.vehicleDriverDesc')}</p></div>
        <div style={{ padding: 12, border: '1px solid #DCE3D9', borderRadius: 12, color: '#33463B', fontSize: 14, lineHeight: 1.5 }}>
          {t('pooling.createPool.areYouDriver')} <a href="/driver/dashboard" target="_blank" rel="noreferrer" style={{ color: '#176B42', fontWeight: 700 }}>{t('pooling.createPool.registerDriverLink')}</a>. {t('pooling.createPool.driverApprovalNote')}
        </div>
        <div style={{ padding: 12, background: '#E7EFE4', borderRadius: 12, color: '#153C2B', fontSize: 15 }}>{t('pooling.createPool.requiredLoad')} <strong>{availableKg.toLocaleString()} kg</strong></div>
        <label style={{ fontWeight: 700, fontSize: 14 }}>{t('pooling.createPool.vehicleTypeLabel')}
          <select value={vehicleType} onChange={(event) => {
            const type = event.target.value;
            setVehicleType(type);
            const presets: Record<string, string> = { 'Small goods vehicle': '1000', Pickup: '2500', 'Medium truck': '5000', 'Large truck': '10000' };
            if (presets[type]) setVehicleCapacity(presets[type]);
          }} style={{ display: 'block', marginTop: 6, width: '100%', height: 48, padding: '0 12px', borderRadius: 12, border: '1px solid #DCE3D9', fontSize: 16, boxSizing: 'border-box', background: '#fff' }}>
            {['Small goods vehicle', 'Pickup', 'Medium truck', 'Large truck', 'Custom'].map((type) => <option key={type}>{type}</option>)}
          </select>
        </label>
        <label style={{ fontWeight: 700, fontSize: 14 }}>{t('pooling.createPool.requiredCapacityLabel')}
          <input type="number" min={Math.max(availableKg, 200)} value={vehicleCapacity} onChange={(event) => { setVehicleType('Custom'); setVehicleCapacity(event.target.value); }} style={{ display: 'block', marginTop: 6, width: '100%', height: 48, padding: '0 12px', borderRadius: 12, border: '1px solid #DCE3D9', fontSize: 16, boxSizing: 'border-box' }} />
        </label>
        {capacityKg > 0 && capacityKg < availableKg && <div role="alert" style={{ color: '#A33D35', fontSize: 13 }}>{t('pooling.createPool.capacityTooLow')} ({availableKg.toLocaleString()} kg).</div>}

        <div style={{ display: 'grid', gap: 8, padding: 12, background: '#F7F6F0', borderRadius: 12 }}>
          <strong style={{ color: '#153C2B' }}>{t('pooling.createPool.pickupForDriverSearch')}</strong>
          {savedPickup && <label style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 44 }}><input type="radio" name="pickup-source" checked={pickupSource === 'saved'} onChange={() => setPickupSource('saved')} /> {t('pooling.createPool.savedPickup')} {savedPickup.pickup_location || t('pooling.createPool.farmListingLocation')}</label>}
          {gpsCandidate && <label style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 44 }}><input type="radio" name="pickup-source" checked={pickupSource === 'gps'} onChange={() => setPickupSource('gps')} /> {t('pooling.createPool.currentGps')} {gpsCandidate.lat.toFixed(5)}, {gpsCandidate.lng.toFixed(5)} (±{Math.round(gpsCandidate.accuracy)} m)</label>}
          <button type="button" className="bf-mobile-btn-secondary" onClick={requestCurrentGps}>{t('pooling.createPool.useCurrentGps')}</button>
          {!selectedPickup && <div style={{ fontSize: 13, color: '#7A4C12' }}>{t('pooling.createPool.noSavedCoords')}</div>}
        </div>

        {driverSearchError && <div role="alert" style={{ color: '#A33D35', padding: 10, background: '#FDECEC', borderRadius: 10 }}>{driverSearchError}</div>}
        <button type="button" className="bf-mobile-btn-secondary" disabled={loadingDrivers || !selectedPickup || !capacityKg || capacityKg < availableKg} onClick={() => void findDrivers()}>
          {loadingDrivers ? t('pooling.createPool.findingDrivers') : t('pooling.createPool.findDriversBtn')}
        </button>
        {drivers.map((driver) => {
          const selectedForRequest = selectedDriverIds.includes(driver.driverId);
          return <article key={driver.driverId} style={{ display: 'grid', gap: 6, border: '1px solid #DCE3D9', borderRadius: 12, padding: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}><strong>{driver.name}</strong><span style={{ color: driver.isDemo ? '#7A4C12' : '#246B48', fontSize: 12 }}>{driver.isDemo ? t('pooling.createPool.demoOnly') : t('pooling.createPool.verifiedDriver')}</span></div>
            <div style={{ color: '#59685F', fontSize: 13 }}>{driver.vehicleType} · {driver.maxCapacityKg.toLocaleString()} kg · {driver.serviceRadiusKm} km {t('pooling.createPool.serviceRadius')}</div>
            <div style={{ color: '#59685F', fontSize: 13 }}>{driver.distanceKm} km {t('pooling.createPool.fromPickup')} · {t('pooling.createPool.active')} {new Date(driver.lastActiveAt).toLocaleString()}</div>
            <div style={{ color: '#59685F', fontSize: 13 }}>{t('pooling.createPool.indicativeCost')} ₹{driver.estimatedCostInr.toLocaleString()} · {driver.costBasis}</div>
            {driver.isDemo && <span style={{ width: 'fit-content', borderRadius: 999, padding: '4px 8px', background: '#FFF0D5', color: '#7A4C12', fontSize: 11, fontWeight: 800 }}>DEMO DRIVER</span>}
            <button type="button" className={selectedForRequest ? 'bf-mobile-btn-primary' : 'bf-mobile-btn-secondary'} onClick={() => setSelectedDriverIds((current) => selectedForRequest ? current.filter((id) => id !== driver.driverId) : [...current, driver.driverId])}>
              {selectedForRequest ? t('pooling.createPool.selectedForRequest') : t('pooling.createPool.requestThisDriver')}
            </button>
          </article>;
        })}
        {drivers.length > 0 && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="bf-mobile-btn-secondary" onClick={() => setSelectedDriverIds(drivers.map((driver) => driver.driverId))}>{t('pooling.createPool.requestNearbyDrivers')} ({drivers.length})</button>
          <button type="button" className="bf-mobile-btn-secondary" onClick={() => setSelectedDriverIds([])}>{t('pooling.createPool.skipDriverSelection')}</button>
        </div>}
        {selectedDriverIds.length > 0 && <div style={{ fontSize: 13, color: '#59685F' }}>{selectedDriverIds.length} {t('pooling.createPool.driversSelectedNote')}</div>}
        <div style={{ padding: 12, background: '#F7EDD8', borderRadius: 12, color: '#7A4C12', fontSize: 13, lineHeight: 1.4 }}>{t('pooling.createPool.indicativeCostDisclaimer')}</div>
        <div style={{ display: 'flex', gap: 9 }}><button type="button" className="bf-mobile-btn-secondary" onClick={() => setStep(1)}>{t('pooling.createPool.back')}</button><button type="button" className="bf-mobile-btn-primary" disabled={!capacityKg || capacityKg < availableKg} onClick={() => setStep(3)}>{t('pooling.createPool.reviewPoolBtn')} <ArrowRight size={17} /></button></div>
      </section>}

      {step === 3 && <section className="bf-mobile-card" style={{ display: 'grid', gap: 12 }}>
        <div className="bf-route-review-heading"><div><Route size={22} /><div><h2>Choose Your Route</h2><p>Compare optimized farmer pickup sequences connecting Haldia to your selected market.</p></div></div><button type="button" className="bf-mobile-btn-secondary" disabled={!selectedMandi} onClick={() => void showRoutePreview()}><MapIcon size={17} /> Route Map</button></div>
        {reviewRouteLoading ? <div className="bf-route-choice">Finding verified farmer pickup routes...</div> : reviewRoute?.journeyRoutes?.length ? reviewRoute.journeyRoutes.map((candidate, index) => {
          const isSelected = candidate.routeId === selectedRouteId;
          const optimized = reviewRoute.journeyRoutes?.[0];
          const delta = Math.max(0, candidate.distanceKm - (optimized?.distanceKm || candidate.distanceKm));
          const extraMinutes = Math.max(0, Math.round((candidate.durationSeconds - (optimized?.durationSeconds || 0)) / 60));
          return <button type="button" key={candidate.routeId} className={`bf-route-choice bf-journey-choice-${index} ${isSelected ? 'bf-route-choice-selected' : ''}`} onClick={() => setSelectedRouteId(candidate.routeId)}><span className="bf-route-choice-radio">{isSelected && <CheckCircle2 size={15} />}</span><span className="bf-route-choice-content"><strong>{candidate.label} {candidate.optimized && <span>Shortest ORS route</span>}</strong><span className="bf-route-metrics"><span><MapPin size={16} /> {candidate.distanceKm.toFixed(2)} km by road{index > 0 ? ` +${delta.toFixed(2)} km` : ''}</span><span><Clock3 size={16} /> {Math.floor(candidate.durationSeconds / 3600)} hr {Math.round((candidate.durationSeconds % 3600) / 60)} min{index > 0 ? ` +${extraMinutes} min` : ''}</span></span><span className="bf-route-via">Haldia {'>'} {candidate.orderedStops.map((stop) => stop.displayName).join(' > ')} {'>'} {selectedMandi?.market}</span></span></button>;
        }) : <div className="bf-route-choice">{reviewRoute ? `Only the direct road route is available: ${reviewRoute.distanceKm.toFixed(2)} km.` : 'Route unavailable'}</div>}
        {reviewRoute?.alternatives?.length ? <details className="bf-direct-route-options"><summary>Direct Haldia &gt; mandi routes (without farmer pickups)</summary>{reviewRoute.alternatives.map((route, index) => <div key={route.routeId}>{index === 0 ? 'Shortest direct route' : `Direct alternative ${index}`} - {route.distanceKm.toFixed(2)} km</div>)}</details> : null}
        {reviewRoute?.demoModeEnabled && <div className="bf-route-notice">Demo farmer stops are for route preview only. They do not join this pool or create bookings.</div>}
        {reviewRoute?.warnings?.map((warning) => <div key={warning} className="bf-route-notice">{warning}</div>)}
        <div className="bf-route-review-layout"><div>{routeDestination && <RouteReviewMap pickup={DEFAULT_ROUTE_PICKUP} destination={routeDestination} routes={reviewRoutes} selectedRouteId={selectedRoute?.routeId || ''} />}</div><div className="bf-route-summary"><h3>Optimized Journey Summary</h3><div><span>Total road distance</span><strong>{selectedRoute ? `${selectedRoute.distanceKm.toFixed(2)} km` : 'Calculating...'}</strong></div><div><span>Estimated time</span><strong>{selectedRoute?.durationSeconds != null ? `${Math.floor(selectedRoute.durationSeconds / 3600)} hr ${Math.round((selectedRoute.durationSeconds % 3600) / 60)} min` : '?'}</strong></div><div><span>Pickup sequence</span><strong>{selectedJourney ? selectedJourney.orderedStops.map((stop) => stop.displayName).join(' > ') : 'Haldia > mandi'}</strong></div><div><span>Demo farmers</span><strong>{selectedJourney?.orderedStops.length ?? 0}</strong></div><div><span>Total load</span><strong>{availableKg.toLocaleString()} kg</strong></div><div><span>Vehicle</span><strong>{vehicleType} / {capacityKg.toLocaleString()} kg</strong></div><div className="bf-capacity-row"><span>Capacity utilization</span><strong>{capacityKg ? Math.min(100, Math.round(availableKg / capacityKg * 100)) : 0}%</strong><div><i style={{ width: `${capacityKg ? Math.min(100, Math.round(availableKg / capacityKg * 100)) : 0}%` }} /></div></div><div><span>Destination</span><strong>{selectedMandi ? `${selectedMandi.market}, ${selectedMandi.district}` : 'Not selected'}</strong></div><div><span>Departure</span><strong>{departureDate || t('pooling.createPool.todayDefault')}</strong></div><div><span>Pickup</span><strong>Haldia</strong></div></div></div>
        {reviewRoute?.routeType === 'straight-line' && <div role="status" className="bf-route-notice">Road routing is unavailable right now; the displayed distance is a straight-line estimate.</div>}
        <div><small style={{ color: '#59685F' }}>{t('pooling.createPool.destinationLabel')}</small><div style={{ fontWeight: 700 }}>{selectedMandi ? `${selectedMandi.market}${selectedMandi.district ? ` (${selectedMandi.district})` : ''}` : ''}</div></div>
        <div><small style={{ color: '#59685F' }}>{t('pooling.createPool.cropListingsLabel')}</small><div style={{ fontWeight: 700 }}>{selected.map((item) => item.commodity || item.crop_name || 'Crop').join(', ')}</div></div>
        <div><small style={{ color: '#59685F' }}>{t('pooling.createPool.loadVehicleLabel')}</small><div style={{ fontWeight: 700 }}>{availableKg.toLocaleString()} kg · {vehicleType} / {capacityKg.toLocaleString()} kg</div></div>
        <div><small style={{ color: '#59685F' }}>{t('pooling.createPool.pickupLabel')}</small><div style={{ fontWeight: 700 }}>{selectedPickup?.label || t('pooling.createPool.gpsRequired')}</div></div>
        <div><small style={{ color: '#59685F' }}>{t('pooling.createPool.departureDateReview')}</small><div style={{ fontWeight: 700 }}>{departureDate || t('pooling.createPool.todayDefault')}</div></div>
        <div><small style={{ color: '#59685F' }}>{t('pooling.createPool.driverRequestLabel')}</small><div style={{ fontWeight: 700 }}>{selectedDriverIds.length ? `${selectedDriverIds.length} ${t('pooling.createPool.driversWillBeRequested')}` : t('pooling.createPool.pendingNoDriver')}</div></div>
        <p style={{ margin: 0, fontSize: 13, color: '#59685F', lineHeight: 1.4 }}>{t('pooling.createPool.reviewDisclaimer')}</p>
        <div style={{ display: 'flex', gap: 9 }}><button type="button" className="bf-mobile-btn-secondary" onClick={() => setStep(2)}>{t('pooling.createPool.back')}</button><button type="button" className="bf-mobile-btn-primary" disabled={submitting || !selectedPickup} onClick={() => void submit()}>{submitting ? t('pooling.createPool.creating') : t('pooling.createPool.createPoolBtn')}</button></div>
      </section>}
    </main>
    <MobileBottomNav />
    {routePreviewOpen && selectedMandi && <RoutePreviewMap
      pickup={routePickup}
      destination={routeDestination}
      destinationLabel={[selectedMandi.market, selectedMandi.district, selectedMandi.state].filter(Boolean).join(', ')}
      pickupLoading={routePickupLoading}
      pickupError={routePickupError}
      destinationLoading={routeDestinationLoading}
      destinationError={routeDestinationError}
      demoCapacityKg={Number(vehicleCapacity)}
      onRetryPickup={() => void showRoutePreview()}
      onClose={() => { setRoutePreviewOpen(false); setRoutePickup(null); }}
    />}
  </div></DesktopPageFrame>;
};
