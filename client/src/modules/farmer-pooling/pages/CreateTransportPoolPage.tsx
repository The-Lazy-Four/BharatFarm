import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, MapPin, Package, Truck } from 'lucide-react';
import { MobilePageHeader } from '../../../components/mobile/ui/MobilePrimitives.js';
import { DesktopPageFrame } from '../../../components/layout/DesktopPageFrame.js';
import { MobileBottomNav } from '../../../components/mobile/MobileBottomNav.js';
import { CropListingDto, FarmerPoolingService } from '../farmerPooling.service.js';
import { MandiAutocomplete, MandiOption } from '../components/MandiAutocomplete.js';

const STEPS = ['Route', 'Crop & Load', 'Vehicle', 'Review'];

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
  const [listings, setListings] = useState<CropListingDto[]>([]);
  const [listingIds, setListingIds] = useState<string[]>([]);
  const [vehicleCapacity, setVehicleCapacity] = useState('5000');
  const [loadingListings, setLoadingListings] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdPoolId, setCreatedPoolId] = useState('');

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

  const submit = async () => {
    if (!selectedMandi) {
      setError('Please select a valid destination mandi from the dropdown.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const result = await FarmerPoolingService.createPool(
        listingIds,
        selectedMandi.market,
        Number(vehicleCapacity),
        selectedMandi.id
      );
      setCreatedPoolId(result.pool.pool_id || result.pool.id || '');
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
        <strong style={{ display: 'block', padding: 14, background: '#E7EFE4', borderRadius: 12, fontSize: 19, overflowWrap: 'anywhere' }}>{createdPoolId}</strong>
        <p style={{ fontSize: 13, color: '#59685F', lineHeight: 1.5 }}>Transporter quotations appear after the pool is confirmed. No fare is available until a transporter submits a quote.</p>
        <button type="button" className="bf-mobile-btn-primary" style={{ width: '100%' }} onClick={() => navigate(`/farmer-pooling/pools/${encodeURIComponent(createdPoolId)}`)}>View pool details</button>
      </section></main><MobileBottomNav />
    </div></DesktopPageFrame>;
  }

  const selected = listings.filter((item) => listingIds.includes(item.listing_id || item.id || ''));
  const capacityKg = Number(vehicleCapacity) || 0;
  const availableKg = selected.reduce((sum, item) => sum + Number(item.remaining_quantity_kg ?? item.quantity_kg ?? item.available_quantity_kg ?? 0), 0);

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
          onSelect={setSelectedMandi}
        />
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
        <div><Truck color="#246B48" /><h2 style={{ margin: '5px 0', color: '#153C2B' }}>Set vehicle capacity</h2><p style={{ margin: 0, color: '#59685F', fontSize: 14 }}>This sets the maximum load for the shared vehicle.</p></div>
        <label style={{ fontWeight: 700, fontSize: 14 }}>Capacity (kg)<input type="number" min={Math.max(availableKg, 200)} value={vehicleCapacity} onChange={(event) => setVehicleCapacity(event.target.value)} style={{ display: 'block', marginTop: 6, width: '100%', height: 48, padding: '0 12px', borderRadius: 12, border: '1px solid #DCE3D9', fontSize: 16, boxSizing: 'border-box' }} /></label>
        {capacityKg > 0 && capacityKg < availableKg && <div role="alert" style={{ color: '#A33D35', fontSize: 13 }}>Vehicle capacity must cover selected listings ({availableKg.toLocaleString()} kg).</div>}
        <div style={{ padding: 12, background: '#E7EFE4', borderRadius: 12, color: '#153C2B', fontSize: 13, lineHeight: 1.4 }}>Vehicle choices and freight quotes become available after a transporter responds to the confirmed pool.</div>
        <div style={{ display: 'flex', gap: 9 }}><button type="button" className="bf-mobile-btn-secondary" onClick={() => setStep(1)}>Back</button><button type="button" className="bf-mobile-btn-primary" disabled={!capacityKg || capacityKg < availableKg} onClick={() => setStep(3)}>Review pool <ArrowRight size={17} /></button></div>
      </section>}

      {step === 3 && <section className="bf-mobile-card" style={{ display: 'grid', gap: 12 }}>
        <h2 style={{ margin: 0, color: '#153C2B' }}>Review your pool</h2>
        <div><small style={{ color: '#59685F' }}>DESTINATION</small><div style={{ fontWeight: 700 }}>{selectedMandi ? `${selectedMandi.market}${selectedMandi.district ? ` (${selectedMandi.district})` : ''}` : ''}</div></div>
        <div><small style={{ color: '#59685F' }}>CROP LISTINGS</small><div style={{ fontWeight: 700 }}>{selected.map((item) => item.commodity || item.crop_name || 'Crop').join(', ')}</div></div>
        <div><small style={{ color: '#59685F' }}>LOAD / VEHICLE CAPACITY</small><div style={{ fontWeight: 700 }}>{availableKg.toLocaleString()} / {capacityKg.toLocaleString()} kg</div></div>
        <p style={{ margin: 0, fontSize: 13, color: '#59685F', lineHeight: 1.4 }}>Pool details and a unique ID will be returned by the server. No transporter or price is selected until verified quotations arrive.</p>
        <div style={{ display: 'flex', gap: 9 }}><button type="button" className="bf-mobile-btn-secondary" onClick={() => setStep(2)}>Back</button><button type="button" className="bf-mobile-btn-primary" disabled={submitting} onClick={() => void submit()}>{submitting ? 'Creating…' : 'Create pool'}</button></div>
      </section>}
    </main>
    <MobileBottomNav />
  </div></DesktopPageFrame>;
};
