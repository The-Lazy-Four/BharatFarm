import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext.js';
import { getSupabaseBrowserClient } from '../../../core/api/supabaseClient.js';
import { MobilePageHeader } from '../../../components/mobile/ui/MobilePrimitives.js';
import { MobileBottomNav } from '../../../components/mobile/MobileBottomNav.js';
import { DesktopPageFrame } from '../../../components/layout/DesktopPageFrame.js';
import { Check, Clock3, Power, RefreshCw, Truck, X } from 'lucide-react';
import { DriverProfileDto, DriverRequestDto, FarmerPoolingService } from '../farmerPooling.service.js';
import { demoDriverWorkflow } from '../demoDriverWorkflow.js';

const statusLabel: Record<string, string> = {
  pending: 'Pending', accepted: 'Accepted', rejected: 'Rejected', taken: 'Already taken', expired: 'Expired',
};

export const DriverDashboardPage: React.FC = () => {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const demoDriverId = import.meta.env.DEV ? searchParams.get('demoDriver') || '' : '';
  const [profile, setProfile] = useState<DriverProfileDto | null>(null);
  const [requests, setRequests] = useState<DriverRequestDto[]>([]);
  const [trips, setTrips] = useState<DriverRequestDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [actingRequestId, setActingRequestId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [name, setName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [vehicleType, setVehicleType] = useState('Medium truck');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [capacityKg, setCapacityKg] = useState('5000');
  const [radiusKm, setRadiusKm] = useState('50');

  const loadData = useCallback(async () => {
    try {
      setError('');
      if (demoDriverId && demoDriverWorkflow.isDemoDriverId(demoDriverId)) {
        const demoRequests = demoDriverWorkflow.getRequests(demoDriverId);
        const current = demoRequests[0]?.driver;
        setProfile(current ? { driver_id: demoDriverId, name: current.name, vehicle_type: current.vehicle_type, registration_number: current.registration_number, max_capacity_kg: current.max_capacity_kg, verification_status: 'VERIFIED', is_online: true, is_demo: true } : null);
        setRequests(demoRequests as DriverRequestDto[]);
        setTrips(demoRequests.filter((request) => request.status === 'accepted') as DriverRequestDto[]);
        return;
      }
      const [loadedProfile, inbox, acceptedTrips] = await Promise.all([
        FarmerPoolingService.getDriverProfile(),
        FarmerPoolingService.getDriverInbox(),
        FarmerPoolingService.getDriverTrips(),
      ]);
      setProfile(loadedProfile);
      setRequests(inbox);
      setTrips(acceptedTrips);
      if (loadedProfile) {
        setName(loadedProfile.name || loadedProfile.full_name || user?.fullName || '');
        setPhone(loadedProfile.phone || user?.phone || '');
        setVehicleType(loadedProfile.vehicle_type || 'Medium truck');
        setRegistrationNumber(loadedProfile.registration_number || '');
        setCapacityKg(String(loadedProfile.max_capacity_kg || 5000));
        setRadiusKm(String(loadedProfile.service_radius_km || 50));
      }
    } catch (err: any) {
      setError(err?.message || 'Driver dashboard could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [demoDriverId, user?.fullName, user?.phone]);

  useEffect(() => { void loadData(); }, [loadData]);

  // Realtime notifications are opportunistic; authenticated API polling remains
  // authoritative because this app uses its own JWT rather than a Supabase session.
  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
    if (supabase && user?.id) {
      channel = supabase.channel(`driver-requests:${user.id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'driver_pool_requests', filter: `driver_id=eq.${user.id}` }, () => void loadData())
        .subscribe((state) => { if (state === 'SUBSCRIBED') void loadData(); });
    }
    const poll = window.setInterval(() => { if (document.visibilityState === 'visible') void loadData(); }, 10_000);
    return () => { window.clearInterval(poll); if (channel && supabase) void supabase.removeChannel(channel); };
  }, [loadData, user?.id]);

  useEffect(() => {
    if (!profile?.is_online || profile?.is_demo) return;
    const heartbeat = window.setInterval(() => {
      if (!navigator.geolocation) return;
      navigator.geolocation.getCurrentPosition((position) => {
        void FarmerPoolingService.driverHeartbeat(true, position.coords.latitude, position.coords.longitude)
          .then(setProfile).catch((err: any) => setError(err?.message || 'GPS heartbeat could not be updated.'));
      }, () => setError('Live GPS is unavailable. Open this page and allow location access to keep the driver visible.'),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 0 });
    }, 30_000);
    return () => window.clearInterval(heartbeat);
  }, [profile?.is_online]);

  const register = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true); setError(''); setNotice('');
    try {
      const saved = await FarmerPoolingService.registerDriver({
        name: name.trim(), phone: phone.trim(), vehicleType: vehicleType.trim(),
        registrationNumber: registrationNumber.trim(), maxCapacityKg: Number(capacityKg), serviceRadiusKm: Number(radiusKm),
      });
      setProfile(saved);
      setNotice('Driver registration saved. Verification must be approved before going online.');
    } catch (err: any) {
      setError(err?.message || 'Driver registration failed.');
    } finally { setSaving(false); }
  };

  const setOnline = async (online: boolean) => {
    setSaving(true); setError(''); setNotice('');
    try {
      if (!online) {
        setProfile(await FarmerPoolingService.driverHeartbeat(false));
        return;
      }
      if (!navigator.geolocation) throw new Error('This device does not support GPS location.');
      const position = await new Promise<GeolocationPosition>((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 }));
      setProfile(await FarmerPoolingService.driverHeartbeat(true, position.coords.latitude, position.coords.longitude));
      setNotice('You are online. Your GPS position is shared with eligible pool organizers while online.');
    } catch (err: any) {
      setError(err?.code === 1 ? 'Location permission is needed to go online.' : err?.message || 'Could not change driver availability.');
    } finally { setSaving(false); }
  };

  const respond = async (request: DriverRequestDto, accept: boolean) => {
    setActingRequestId(request.request_id); setError(''); setNotice('');
    try {
      if (demoDriverId && demoDriverWorkflow.isDemoDriverId(demoDriverId)) {
        const updated = demoDriverWorkflow.respond(request.request_id, accept);
        if (updated?.status === 'accepted') setNotice('Demo driver accepted. Vehicle details are assigned to this pool. Return to the pool to confirm the vehicle and open the map.');
        else if (accept) setNotice('Another demo driver already accepted this pool request.');
        await loadData();
        return;
      }
      const result = await FarmerPoolingService.respondToDriverRequest(request.request_id, accept);
      if (result.status === 'taken') setNotice('Already taken by another driver.');
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Could not respond to the driver request.');
      await loadData();
    } finally { setActingRequestId(''); }
  };

  const renderRequest = (request: DriverRequestDto, inbox: boolean) => {
    const pool: any = request.pool || {};
    return <article key={request.request_id} className="bf-mobile-card" style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
        <div><small style={{ color: '#59685F' }}>POOL {String(request.pool_id).slice(0, 8).toUpperCase()}</small><h3 style={{ margin: '3px 0', color: '#153C2B' }}>{pool.commodity || 'Transport request'}</h3></div>
        <span style={{ padding: '5px 9px', borderRadius: 999, background: request.status === 'accepted' ? '#E7EFE4' : '#F0EEE5', color: '#246B48', fontSize: 12, fontWeight: 800 }}>{statusLabel[request.status] || request.status}</span>
      </div>
      <div style={{ color: '#59685F', fontSize: 14 }}>Destination: <strong style={{ color: '#1B2A21' }}>{pool.target_mandi ? `${pool.target_mandi}${pool.target_district ? `, ${pool.target_district}` : ''}` : 'Mandi details available in pool'}</strong></div>
      <div style={{ color: '#59685F', fontSize: 14 }}>Pool capacity: <strong style={{ color: '#1B2A21' }}>{Number(pool.total_required_capacity || 0).toLocaleString()} kg</strong></div>
      {request.status === 'pending' && <div style={{ color: '#59685F', fontSize: 13 }}>Request expires {new Date(request.expires_at).toLocaleString()}</div>}
      {inbox && request.status === 'pending' && <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="bf-mobile-btn-primary" disabled={actingRequestId === request.request_id} onClick={() => void respond(request, true)} style={{ minHeight: 44, flex: 1 }}><Check size={17} /> Accept</button>
        <button type="button" className="bf-mobile-btn-secondary" disabled={actingRequestId === request.request_id} onClick={() => void respond(request, false)} style={{ minHeight: 44, flex: 1 }}><X size={17} /> Reject</button>
      </div>}
      <a href={`/farmer-pooling/pools/${encodeURIComponent(request.pool_id)}`} style={{ color: '#246B48', fontWeight: 700, fontSize: 14 }}>Open pool details</a>
    </article>;
  };

  const verified = ['verified', 'approved'].includes(String(profile?.verification_status || '').toLowerCase());
  const pendingRequests = requests.filter((request) => request.status === 'pending');

  return <DesktopPageFrame className="bf-transport-shell"><div className="bf-mobile-shell bf-transport-page" style={{ minHeight: '100vh', paddingBottom: 100 }}>
    <MobilePageHeader title="Driver dashboard" subtitle="Registration, requests and trips" backTo="/farmer-pooling/pools" />
    <main style={{ maxWidth: 860, margin: '0 auto', padding: 16, display: 'grid', gap: 14 }}>
      {error && <div role="alert" className="bf-mobile-card" style={{ color: '#A33D35' }}>{error}</div>}
      {notice && <div role="status" className="bf-mobile-card" style={{ color: '#246B48' }}>{notice}</div>}
      {loading ? <div className="bf-mobile-card" style={{ padding: 24, textAlign: 'center' }}>Loading driver dashboard…</div> : !profile ? (
        <form className="bf-mobile-card" onSubmit={(event) => void register(event)} style={{ display: 'grid', gap: 12 }}>
          <h2 style={{ margin: 0, color: '#153C2B' }}>Driver registration</h2>
          <p style={{ margin: 0, color: '#59685F' }}>Registration details are reviewed before driver discovery is enabled.</p>
          <label>Name<input required value={name} onChange={(event) => setName(event.target.value)} className="bf-mobile-input" /></label>
          <label>Phone<input required type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} className="bf-mobile-input" /></label>
          <label>Vehicle type<input required value={vehicleType} onChange={(event) => setVehicleType(event.target.value)} className="bf-mobile-input" /></label>
          <label>Vehicle registration number<input required value={registrationNumber} onChange={(event) => setRegistrationNumber(event.target.value)} className="bf-mobile-input" /></label>
          <label>Maximum capacity (kg)<input required type="number" min="1" value={capacityKg} onChange={(event) => setCapacityKg(event.target.value)} className="bf-mobile-input" /></label>
          <label>Service radius (km)<input required type="number" min="1" max="500" value={radiusKm} onChange={(event) => setRadiusKm(event.target.value)} className="bf-mobile-input" /></label>
          <button className="bf-mobile-btn-primary" disabled={saving} style={{ minHeight: 44 }}>{saving ? 'Saving…' : 'Register as driver'}</button>
        </form>
      ) : <>
        <section className="bf-mobile-card" style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Truck color="#246B48" /><h2 style={{ margin: 0, color: '#153C2B' }}>Your vehicle</h2></div>
          <div><strong>{profile.name || profile.full_name}</strong> · {profile.vehicle_type} · {profile.registration_number}</div>
          <div style={{ color: '#59685F', fontSize: 14 }}>Capacity {Number(profile.max_capacity_kg || 0).toLocaleString()} kg · Service radius {profile.service_radius_km || 50} km</div>
          <div style={{ fontSize: 14 }}>Verification: <strong>{profile.verification_status || 'PENDING'}</strong></div>
          <div style={{ fontSize: 13, color: '#59685F' }}>{profile.last_seen_at ? `Last GPS heartbeat ${new Date(profile.last_seen_at).toLocaleString()}` : 'No GPS heartbeat yet.'}</div>
          {!verified && <div style={{ padding: 10, borderRadius: 10, background: '#FFF0D5', color: '#7A4C12', fontSize: 13 }}>Verification must be approved before you can go online or accept requests.</div>}
          {profile.is_demo ? <div style={{ padding: 10, background: '#FFF0D5', color: '#7A4C12', borderRadius: 10, fontSize: 13, fontWeight: 800 }}>DEMO DRIVER · simulated status; no live GPS or tracking</div> : <button type="button" className={profile.is_online ? 'bf-mobile-btn-secondary' : 'bf-mobile-btn-primary'} disabled={saving || (!verified && !profile.is_online)} onClick={() => void setOnline(!profile.is_online)} style={{ minHeight: 44 }}>
            <Power size={17} /> {saving ? 'Updating…' : profile.is_online ? 'Go offline' : 'Go online (share GPS)'}
          </button>}
        </section>
        <section style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><h2 style={{ margin: 0, color: '#153C2B' }}>Incoming requests</h2><button type="button" onClick={() => void loadData()} aria-label="Refresh requests" className="bf-mobile-btn-secondary" style={{ minHeight: 44 }}><RefreshCw size={17} /> Refresh</button></div>
          {pendingRequests.length ? pendingRequests.map((request) => renderRequest(request, true)) : <div className="bf-mobile-card" style={{ color: '#59685F' }}>No pending requests. This list refreshes automatically about every 10 seconds while the page is open.</div>}
          {requests.filter((request) => request.status !== 'pending').map((request) => renderRequest(request, false))}
        </section>
        <section style={{ display: 'grid', gap: 10 }}>
          <h2 style={{ margin: 0, color: '#153C2B' }}>Accepted trips</h2>
          {trips.length ? trips.map((trip) => renderRequest(trip, false)) : <div className="bf-mobile-card" style={{ color: '#59685F' }}><Clock3 size={17} /> No accepted trips yet.</div>}
        </section>
      </>}
    </main>
    <MobileBottomNav />
  </div></DesktopPageFrame>;
};

