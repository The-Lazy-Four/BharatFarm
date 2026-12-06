import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Map as MapIcon, MapPin, Package, Truck } from 'lucide-react';
import { MobilePageHeader } from '../../../components/mobile/ui/MobilePrimitives.js';
import { DesktopPageFrame } from '../../../components/layout/DesktopPageFrame.js';
import { MobileBottomNav } from '../../../components/mobile/MobileBottomNav.js';
import { CropListingDto, DriverCandidateDto, FarmerPoolingService } from '../farmerPooling.service.js';
import { MandiAutocomplete, MandiOption } from '../components/MandiAutocomplete.js';
import { RoutePreviewMap } from '../components/RoutePreviewMap.js';
import { demoDriverWorkflow } from '../demoDriverWorkflow.js';
import { resolveMandiCoordinates, RoutePoint } from '../routePreview.service.js';

const STEPS = ['Route', 'Crop & Load', 'Vehicle', 'Review'];
const DEFAULT_ROUTE_PICKUP: RoutePoint = {
  label: 'Gandhi Nagar, Haldia (approximate default pickup)',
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
    setRoutePickup(null);
    setRoutePickupError('');
    setRoutePickupLoading(true);
    setRouteDestination(null);
    setRouteDestinationError('');
    setRouteDestinationLoading(true);

    const pickupTask = (async () => {
      try {
        const gps = await getFreshPreciseLocation();
        setRoutePickup(gps);
      } catch (gpsError: any) {
        setRoutePickupError(gpsError?.message || 'Precise GPS was unavailable.');
        setRoutePickup(DEFAULT_ROUTE_PICKUP);
      } finally {
        setRoutePickupLoading(false);
      }
    })();

    const destinationTask = resolveMandiCoordinates(requestedMandi.market, requestedMandi.district, requestedMandi.state)
      .then((coordinates) => {
        const destination = {
          label: [requestedMandi.market, requestedMandi.district, requestedMandi.state].filter(Boolean).join(', '),
          ...coordinates,
        };
        setRouteDestination(destination);
        setSelectedMandi((current) => current?.id === requestedMandi.id ? { ...current, ...coordinates } : current);
      })
      .catch(() => setRouteDestinationError('Location of this mandi is not available.'))
      .finally(() => setRouteDestinationLoading(false));

    await Promise.all([pickupTask, destinationTask]);
  };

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
      .catch((err: any) => { if (active) setError(err?.message || 'Could not load available crop listings.'); })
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
      setDriverSearchError('This device does not support GPS location.');
      return;
    }
    setDriverSearchError('');
    navigator.geolocation.getCurrentPosition(
      (position) => setGpsCandidate({ lat: position.coords.latitude, lng: position.coords.longitude, accuracy: position.coords.accuracy }),
      (err) => setDriverSearchError(err.code === err.PERMISSION_DENIED ? 'Location permission was declined.' : 'Could not read the current GPS position. Retry or use a saved pickup.'),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const findDrivers = async () => {
    if (!selectedPickup || availableKg <= 0) {
      setDriverSearchError('Select crop listings and confirm a saved pickup coordinate or current GPS first.');
      return;
    }
    setLoadingDrivers(true);
    setDriverSearchError('');
    try {
      setDrivers(await FarmerPoolingService.discoverDrivers(availableKg, selectedPickup.lat, selectedPickup.lng));
    } catch (err: any) {
      setDriverSearchError(err?.message || 'Nearby driver search failed.');
    } finally {
      setLoadingDrivers(false);
    }
  };

  const submit = async () => {
    if (!selectedMandi) {
      setError('Please select a valid destination mandi from the dropdown.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      if (!selectedPickup) throw new Error('Confirm a saved farm pickup coordinate or current GPS before creating the pool.');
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
      if (!id) throw new Error('The server created a pool without returning its ID.');
      setCreatedPoolId(id);
      setCreationNotice('Pool is open for farmers to find and join. Driver status is pending until a driver accepts.');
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
      setError(err?.message || 'The pool could not be created.');
    } finally {
      setSubmitting(false);
    }
  };

  if (createdPoolId) {
    return <DesktopPageFrame className="bf-transport-shell"><div className="bf-mobile-shell" style={{ minHeight: '100vh', paddingBottom: 90 }}>
      <MobilePageHeader title="Pool created" backTo="/farmer-pooling/pools" />
      <main style={{ padding: 16 }}><section className="bf-mobile-card" style={{ textAlign: 'center', padding: 24 }}>
        <CheckCircle2 size={42} color="#246B48" style={{ margin: '0 auto 12px' }} />
        <h2 style={{ margin: '0 0 8px', color: '#153C2B', fontSize: 23 }}>Your pool is ready</h2>
        <p style={{ color: '#59685F' }}>Share this Pool ID with farmers joining your trip.</p>
        {creationNotice && <p role="status" style={{ padding: 12, borderRadius: 10, background: '#E7EFE4', color: '#153C2B' }}>{creationNotice}</p>}
        {import.meta.env.DEV && drivers.filter((driver) => selectedDriverIds.includes(driver.driverId) && demoDriverWorkflow.isDemoDriverId(driver.driverId)).map((driver) => <button key={driver.driverId} type="button" className="bf-mobile-btn-secondary" onClick={() => navigate(`/driver/dashboard?demoDriver=${encodeURIComponent(driver.driverId)}`)}>Open {driver.name} · DEMO DRIVER dashboard</button>)}
        <strong style={{ display: 'block', padding: 14, background: '#E7EFE4', borderRadius: 12, fontSize: 19, overflowWrap: 'anywhere' }}>{createdPoolId}</strong>
        <p style={{ fontSize: 13, color: '#59685F', lineHeight: 1.5 }}>Transporter quotations appear after the pool is confirmed. No fare is available until a transporter submits a quote.</p>
        <button type="button" className="bf-mobile-btn-primary" style={{ width: '100%' }} onClick={() => navigate(`/farmer-pooling/pools/${encodeURIComponent(createdPoolId)}`)}>View pool details</button>
      </section></main><MobileBottomNav />
    </div></DesktopPageFrame>;
  }

  const capacityKg = Number(vehicleCapacity) || 0;

  return <DesktopPageFrame className="bf-transport-shell"><div className="bf-mobile-shell bf-transport-page" style={{ minHeight: '100vh', paddingBottom: 90 }}>
    <MobilePageHeader title="Create transport pool" subtitle={`Step ${step + 1} of ${STEPS.length} · ${STEPS[step]}`} backTo="/farmer-pooling/pools" />
    <main className="bf-transport-form-layout" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }} aria-label={`Step ${step + 1} of 4`}>
        {STEPS.map((label, index) => <div key={label}><div style={{ height: 6, borderRadius: 99, background: index <= step ? '#246B48' : '#DCE3D9', marginBottom: 5 }} /><span style={{ fontSize: 11, color: index === step ? '#153C2B' : '#59685F', fontWeight: index === step ? 800 : 600 }}>{label}</span></div>)}
      </div>
      {error && <div role="alert" className="bf-mobile-card" style={{ color: '#A33D35' }}>{error}</div>}

      {step === 0 && <section className="bf-mobile-card" style={{ display: 'grid', gap: 14 }}>
        <div><MapPin color="#246B48" /><h2 style={{ margin: '5px 0', color: '#153C2B' }}>Where are you going?</h2><p style={{ margin: 0, color: '#59685F', fontSize: 14 }}>Choose an official mandi your crop listing is headed to.</p></div>
        <MandiAutocomplete
          initialMandiName={initialMandi}
          selectedMandi={selectedMandi}
          onSelect={(mandi) => {
            setSelectedMandi(mandi);
            if (!mandi) {
              setRoutePreviewOpen(false);
              setRoutePickup(null);
              setRouteDestination(null);
            }
          }}
        />
        {selectedMandi && <button type="button" className="bf-mobile-btn-secondary" onClick={() => void showRoutePreview()} style={{ minHeight: 44, color: '#246B48', borderColor: '#A8C7B1' }}><MapIcon size={17} /> Open in map</button>}
        <label style={{ display: 'grid', gap: 6, fontWeight: 700, color: '#153C2B' }}>Departure date (optional)
          <input type="date" min={new Date().toLocaleDateString('en-CA')} value={departureDate} onChange={(event) => setDepartureDate(event.target.value)} style={{ height: 46, padding: '0 12px', borderRadius: 10, border: '1px solid #DCE3D9' }} />
        </label>
        <div style={{ color: '#59685F', fontSize: 13 }}>Expected departure time: Not confirmed yet.</div>
        <div style={{ padding: 12, background: '#F7EDD8', borderRadius: 12, color: '#7A4C12', fontSize: 13, lineHeight: 1.4 }}>Pickup points come from your saved crop listings. Add a listing first if it is not available in the next step.</div>
        <button type="button" className="bf-mobile-btn-primary" disabled={!selectedMandi} onClick={() => setStep(1)}>Choose crop listings <ArrowRight size={17} /></button>
      </section>}

      {step === 1 && <section className="bf-mobile-card" style={{ display: 'grid', gap: 12 }}>
        <div><Package color="#246B48" /><h2 style={{ margin: '5px 0', color: '#153C2B' }}>Add your harvest</h2><p style={{ margin: 0, color: '#59685F', fontSize: 14 }}>Select available listings to build this pool.</p></div>
        {loadingListings ? <p>Loading your listings…</p> : listings.length === 0 ? <div style={{ padding: 14, background: '#F0EEE5', borderRadius: 12 }}><p style={{ marginTop: 0 }}>No available crop listings were found.</p><button type="button" className="bf-mobile-btn-secondary" onClick={() => navigate(`/farmer/listings?returnTo=create-pool&mandi=${encodeURIComponent(selectedMandi?.market || '')}&district=${encodeURIComponent(selectedMandi?.district || '')}&state=${encodeURIComponent(selectedMandi?.state || '')}`)}>Create a crop listing</button></div> : listings.map((item) => {
          const id = item.listing_id || item.id || '';
          const active = listingIds.includes(id);
          return <label key={id} style={{ display: 'flex', gap: 11, alignItems: 'center', padding: 12, borderRadius: 13, border: `1px solid ${active ? '#246B48' : '#DCE3D9'}`, background: active ? '#E7EFE4' : '#FFFDF8' }}><input type="checkbox" checked={active} onChange={(event) => {
            if (event.target.checked) {
              const selectedCrop = selected[0]?.commodity || selected[0]?.crop_name;
              const listingCrop = item.commodity || item.crop_name;
              if (selectedCrop && listingCrop && selectedCrop.toLocaleLowerCase() !== listingCrop.toLocaleLowerCase()) {
                setError('A transport pool can carry one crop type. Create separate pools for other crops.');
                return;
              }
              setError('');
              setListingIds((current) => [...current, id]);
            } else {
              setListingIds((current) => current.filter((value) => value !== id));
              setError('');
            }
          }} /><span><strong>{item.commodity || item.crop_name || 'Crop'}</strong><br /><small style={{ color: '#59685F' }}>{Number(item.remaining_quantity_kg ?? item.quantity_kg ?? item.available_quantity_kg ?? 0).toLocaleString()} kg · {item.pickup_location || 'Farm pickup'}</small></span></label>;
        })}
        {availableKg > 0 && <div style={{ fontSize: 14, color: '#59685F' }}>Selected load: <strong style={{ color: '#153C2B' }}>{availableKg.toLocaleString()} kg</strong></div>}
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
            + Add new crop listing
          </button>
        )}
        <div style={{ display: 'flex', gap: 9 }}><button type="button" className="bf-mobile-btn-secondary" onClick={() => setStep(0)}>Back</button><button type="button" className="bf-mobile-btn-primary" disabled={!listingIds.length} onClick={() => setStep(2)}>Next <ArrowRight size={17} /></button></div>
      </section>}

      {step === 2 && <section className="bf-mobile-card" style={{ display: 'grid', gap: 14 }}>
        <div><Truck color="#246B48" /><h2 style={{ margin: '5px 0', color: '#153C2B' }}>Vehicle & driver discovery</h2><p style={{ margin: 0, color: '#59685F', fontSize: 14 }}>Choose capacity for the complete load, then search nearby verified drivers.</p></div>
        <div style={{ padding: 12, border: '1px solid #DCE3D9', borderRadius: 12, color: '#33463B', fontSize: 14, lineHeight: 1.5 }}>
          Are you a driver? <a href="/driver/dashboard" target="_blank" rel="noreferrer" style={{ color: '#176B42', fontWeight: 700 }}>Register or sign in as a driver</a>. Once your registration is approved and you share GPS while online, farmers can request your vehicle within 50 km of pickup.
        </div>
        <div style={{ padding: 12, background: '#E7EFE4', borderRadius: 12, color: '#153C2B', fontSize: 15 }}>Required load: <strong>{availableKg.toLocaleString()} kg</strong></div>
        <label style={{ fontWeight: 700, fontSize: 14 }}>Vehicle type
          <select value={vehicleType} onChange={(event) => {
            const type = event.target.value;
            setVehicleType(type);
            const presets: Record<string, string> = { 'Small goods vehicle': '1000', Pickup: '2500', 'Medium truck': '5000', 'Large truck': '10000' };
            if (presets[type]) setVehicleCapacity(presets[type]);
          }} style={{ display: 'block', marginTop: 6, width: '100%', height: 48, padding: '0 12px', borderRadius: 12, border: '1px solid #DCE3D9', fontSize: 16, boxSizing: 'border-box', background: '#fff' }}>
            {['Small goods vehicle', 'Pickup', 'Medium truck', 'Large truck', 'Custom'].map((type) => <option key={type}>{type}</option>)}
          </select>
        </label>
        <label style={{ fontWeight: 700, fontSize: 14 }}>Required vehicle capacity (kg)
          <input type="number" min={Math.max(availableKg, 200)} value={vehicleCapacity} onChange={(event) => { setVehicleType('Custom'); setVehicleCapacity(event.target.value); }} style={{ display: 'block', marginTop: 6, width: '100%', height: 48, padding: '0 12px', borderRadius: 12, border: '1px solid #DCE3D9', fontSize: 16, boxSizing: 'border-box' }} />
        </label>
        {capacityKg > 0 && capacityKg < availableKg && <div role="alert" style={{ color: '#A33D35', fontSize: 13 }}>Capacity must cover the complete selected load ({availableKg.toLocaleString()} kg).</div>}

        <div style={{ display: 'grid', gap: 8, padding: 12, background: '#F7F6F0', borderRadius: 12 }}>
          <strong style={{ color: '#153C2B' }}>Pickup location used for driver search</strong>
          {savedPickup && <label style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 44 }}><input type="radio" name="pickup-source" checked={pickupSource === 'saved'} onChange={() => setPickupSource('saved')} /> Saved pickup: {savedPickup.pickup_location || 'Farm listing location'}</label>}
          {gpsCandidate && <label style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 44 }}><input type="radio" name="pickup-source" checked={pickupSource === 'gps'} onChange={() => setPickupSource('gps')} /> Current GPS: {gpsCandidate.lat.toFixed(5)}, {gpsCandidate.lng.toFixed(5)} (±{Math.round(gpsCandidate.accuracy)} m)</label>}
          <button type="button" className="bf-mobile-btn-secondary" onClick={requestCurrentGps}>Use current GPS (asks permission)</button>
          {!selectedPickup && <div style={{ fontSize: 13, color: '#7A4C12' }}>No saved pickup coordinates are available. Share and select current GPS to search and create the pool.</div>}
        </div>

        {driverSearchError && <div role="alert" style={{ color: '#A33D35', padding: 10, background: '#FDECEC', borderRadius: 10 }}>{driverSearchError}</div>}
        <button type="button" className="bf-mobile-btn-secondary" disabled={loadingDrivers || !selectedPickup || !capacityKg || capacityKg < availableKg} onClick={() => void findDrivers()}>
          {loadingDrivers ? 'Finding eligible drivers…' : 'Find nearby verified drivers'}
        </button>
        {drivers.map((driver) => {
          const selectedForRequest = selectedDriverIds.includes(driver.driverId);
          return <article key={driver.driverId} style={{ display: 'grid', gap: 6, border: '1px solid #DCE3D9', borderRadius: 12, padding: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}><strong>{driver.name}</strong><span style={{ color: driver.isDemo ? '#7A4C12' : '#246B48', fontSize: 12 }}>{driver.isDemo ? 'Demo only' : 'Verified driver'}</span></div>
            <div style={{ color: '#59685F', fontSize: 13 }}>{driver.vehicleType} · {driver.maxCapacityKg.toLocaleString()} kg · {driver.serviceRadiusKm} km service radius</div>
            <div style={{ color: '#59685F', fontSize: 13 }}>About {driver.distanceKm} km from pickup (straight-line estimate) · Active {new Date(driver.lastActiveAt).toLocaleString()}</div>
            <div style={{ color: '#59685F', fontSize: 13 }}>Indicative travel cost ₹{driver.estimatedCostInr.toLocaleString()} · {driver.costBasis}</div>
            {driver.isDemo && <span style={{ width: 'fit-content', borderRadius: 999, padding: '4px 8px', background: '#FFF0D5', color: '#7A4C12', fontSize: 11, fontWeight: 800 }}>DEMO DRIVER</span>}
            <button type="button" className={selectedForRequest ? 'bf-mobile-btn-primary' : 'bf-mobile-btn-secondary'} onClick={() => setSelectedDriverIds((current) => selectedForRequest ? current.filter((id) => id !== driver.driverId) : [...current, driver.driverId])}>
              {selectedForRequest ? 'Selected for request' : 'Request this driver'}
            </button>
          </article>;
        })}
        {drivers.length > 0 && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="bf-mobile-btn-secondary" onClick={() => setSelectedDriverIds(drivers.map((driver) => driver.driverId))}>Request nearby drivers ({drivers.length})</button>
          <button type="button" className="bf-mobile-btn-secondary" onClick={() => setSelectedDriverIds([])}>Skip driver selection</button>
        </div>}
        {selectedDriverIds.length > 0 && <div style={{ fontSize: 13, color: '#59685F' }}>{selectedDriverIds.length} driver(s) receive a real request after pool creation. Status will appear on the pool page.</div>}
        <div style={{ padding: 12, background: '#F7EDD8', borderRadius: 12, color: '#7A4C12', fontSize: 13, lineHeight: 1.4 }}>Any shown cost is only an indicative estimate based on approximate straight-line distance. Final fare comes from the driver's quote.</div>
        <div style={{ display: 'flex', gap: 9 }}><button type="button" className="bf-mobile-btn-secondary" onClick={() => setStep(1)}>Back</button><button type="button" className="bf-mobile-btn-primary" disabled={!capacityKg || capacityKg < availableKg} onClick={() => setStep(3)}>Review pool <ArrowRight size={17} /></button></div>
      </section>}

      {step === 3 && <section className="bf-mobile-card" style={{ display: 'grid', gap: 12 }}>
        <h2 style={{ margin: 0, color: '#153C2B' }}>Review your pool</h2>
        <div><small style={{ color: '#59685F' }}>DESTINATION</small><div style={{ fontWeight: 700 }}>{selectedMandi ? `${selectedMandi.market}${selectedMandi.district ? ` (${selectedMandi.district})` : ''}` : ''}</div></div>
        <div><small style={{ color: '#59685F' }}>CROP LISTINGS</small><div style={{ fontWeight: 700 }}>{selected.map((item) => item.commodity || item.crop_name || 'Crop').join(', ')}</div></div>
        <div><small style={{ color: '#59685F' }}>LOAD / VEHICLE</small><div style={{ fontWeight: 700 }}>{availableKg.toLocaleString()} kg · {vehicleType} / {capacityKg.toLocaleString()} kg</div></div>
        <div><small style={{ color: '#59685F' }}>PICKUP</small><div style={{ fontWeight: 700 }}>{selectedPickup?.label || 'GPS confirmation required'}</div></div>
        <div><small style={{ color: '#59685F' }}>DEPARTURE DATE</small><div style={{ fontWeight: 700 }}>{departureDate || 'Today (default)'}</div></div>
        <div><small style={{ color: '#59685F' }}>DRIVER REQUEST</small><div style={{ fontWeight: 700 }}>{selectedDriverIds.length ? `${selectedDriverIds.length} driver(s) will be requested; status pending` : 'Pending; pool can be created without a driver'}</div></div>
        <p style={{ margin: 0, fontSize: 13, color: '#59685F', lineHeight: 1.4 }}>Pool details and a unique ID will be returned by the server. No transporter or price is selected until verified quotations arrive.</p>
        <div style={{ display: 'flex', gap: 9 }}><button type="button" className="bf-mobile-btn-secondary" onClick={() => setStep(2)}>Back</button><button type="button" className="bf-mobile-btn-primary" disabled={submitting || !selectedPickup} onClick={() => void submit()}>{submitting ? 'Creating…' : 'Create pool'}</button></div>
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
      onRetryPickup={() => void showRoutePreview()}
      onClose={() => { setRoutePreviewOpen(false); setRoutePickup(null); }}
    />}
  </div></DesktopPageFrame>;
};
