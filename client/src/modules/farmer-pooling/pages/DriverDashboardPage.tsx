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
import { useLanguage } from '../../../context/LanguageContext';

const statusLabel: Record<string, string> = {
  pending: 'Pending', accepted: 'Accepted', rejected: 'Rejected', taken: 'Already taken', expired: 'Expired',
};

export const DriverDashboardPage: React.FC = () => {
  const { t } = useLanguage();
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
      setError(err?.message || t('pooling.driver.loadError'));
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
          .then(setProfile).catch((err: any) => setError(err?.message || t('pooling.driver.heartbeatError')));
      }, () => setError(t('pooling.driver.gpsUnavailable')),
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
      setNotice(t('pooling.driver.registrationSaved'));
    } catch (err: any) {
      setError(err?.message || t('pooling.driver.registrationFailed'));
    } finally { setSaving(false); }
  };

  const setOnline = async (online: boolean) => {
    setSaving(true); setError(''); setNotice('');
    try {
      if (!online) {
        setProfile(await FarmerPoolingService.driverHeartbeat(false));
        return;
      }
      if (!navigator.geolocation) throw new Error(t('pooling.driver.noGpsSupport'));
      const position = await new Promise<GeolocationPosition>((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 }));
      setProfile(await FarmerPoolingService.driverHeartbeat(true, position.coords.latitude, position.coords.longitude));
      setNotice(t('pooling.driver.onlineNotice'));
    } catch (err: any) {
      setError(err?.code === 1 ? t('pooling.driver.locationPermissionNeeded') : err?.message || t('pooling.driver.availabilityError'));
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
      if (result.status === 'taken') setNotice(t('pooling.driver.alreadyTaken'));
      await loadData();
    } catch (err: any) {
      setError(err?.message || t('pooling.driver.respondError'));
      await loadData();
    } finally { setActingRequestId(''); }
  };

  const renderRequest = (request: DriverRequestDto, inbox: boolean) => {
    const pool: any = request.pool || {};
    return <article key={request.request_id} className="bf-mobile-card" style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
        <div><small style={{ color: '#59685F' }}>{t('pooling.driver.poolLabel')} {String(request.pool_id).slice(0, 8).toUpperCase()}</small><h3 style={{ margin: '3px 0', color: '#153C2B' }}>{pool.commodity || t('pooling.driver.transportRequest')}</h3></div>
        <span style={{ padding: '5px 9px', borderRadius: 999, background: request.status === 'accepted' ? '#E7EFE4' : '#F0EEE5', color: '#246B48', fontSize: 12, fontWeight: 800 }}>{statusLabel[request.status] || request.status}</span>
      </div>
      <div style={{ color: '#59685F', fontSize: 14 }}>{t('pooling.driver.destinationLabel')} <strong style={{ color: '#1B2A21' }}>{pool.target_mandi ? `${pool.target_mandi}${pool.target_district ? `, ${pool.target_district}` : ''}` : t('pooling.driver.mandiInPool')}</strong></div>
      <div style={{ color: '#59685F', fontSize: 14 }}>{t('pooling.driver.poolCapacityLabel')} <strong style={{ color: '#1B2A21' }}>{Number(pool.total_required_capacity || 0).toLocaleString()} kg</strong></div>
      {request.status === 'pending' && <div style={{ color: '#59685F', fontSize: 13 }}>{t('pooling.driver.expires')} {new Date(request.expires_at).toLocaleString()}</div>}
      {inbox && request.status === 'pending' && <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="bf-mobile-btn-primary" disabled={actingRequestId === request.request_id} onClick={() => void respond(request, true)} style={{ minHeight: 44, flex: 1 }}><Check size={17} /> {t('pooling.driver.accept')}</button>
        <button type="button" className="bf-mobile-btn-secondary" disabled={actingRequestId === request.request_id} onClick={() => void respond(request, false)} style={{ minHeight: 44, flex: 1 }}><X size={17} /> {t('pooling.driver.reject')}</button>
      </div>}
      <a href={`/farmer-pooling/pools/${encodeURIComponent(request.pool_id)}`} style={{ color: '#246B48', fontWeight: 700, fontSize: 14 }}>{t('pooling.driver.openPoolDetails')}</a>
    </article>;
  };

  const verified = ['verified', 'approved'].includes(String(profile?.verification_status || '').toLowerCase());
  const pendingRequests = requests.filter((request) => request.status === 'pending');

  return <DesktopPageFrame className="bf-transport-shell"><div className="bf-mobile-shell bf-transport-page" style={{ minHeight: '100vh', paddingBottom: 100 }}>
    <MobilePageHeader title={t('pooling.driver.pageTitle')} subtitle={t('pooling.driver.pageSubtitle')} backTo="/farmer-pooling/pools" />
    <main style={{ maxWidth: 860, margin: '0 auto', padding: 16, display: 'grid', gap: 14 }}>
      {error && <div role="alert" className="bf-mobile-card" style={{ color: '#A33D35' }}>{error}</div>}
      {notice && <div role="status" className="bf-mobile-card" style={{ color: '#246B48' }}>{notice}</div>}
      {loading ? <div className="bf-mobile-card" style={{ padding: 24, textAlign: 'center' }}>{t('pooling.driver.loading')}</div> : !profile ? (
        <form className="bf-mobile-card" onSubmit={(event) => void register(event)} style={{ display: 'grid', gap: 12 }}>
          <h2 style={{ margin: 0, color: '#153C2B' }}>{t('pooling.driver.regTitle')}</h2>
          <p style={{ margin: 0, color: '#59685F' }}>{t('pooling.driver.regSubtitle')}</p>
          <label>{t('pooling.driver.nameLabel')}<input required value={name} onChange={(event) => setName(event.target.value)} className="bf-mobile-input" /></label>
          <label>{t('pooling.driver.phoneLabel')}<input required type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} className="bf-mobile-input" /></label>
          <label>{t('pooling.driver.vehicleTypeLabel')}<input required value={vehicleType} onChange={(event) => setVehicleType(event.target.value)} className="bf-mobile-input" /></label>
          <label>{t('pooling.driver.regNumberLabel')}<input required value={registrationNumber} onChange={(event) => setRegistrationNumber(event.target.value)} className="bf-mobile-input" /></label>
          <label>{t('pooling.driver.maxCapacityLabel')}<input required type="number" min="1" value={capacityKg} onChange={(event) => setCapacityKg(event.target.value)} className="bf-mobile-input" /></label>
          <label>{t('pooling.driver.serviceRadiusLabel')}<input required type="number" min="1" max="500" value={radiusKm} onChange={(event) => setRadiusKm(event.target.value)} className="bf-mobile-input" /></label>
          <button className="bf-mobile-btn-primary" disabled={saving} style={{ minHeight: 44 }}>{saving ? t('pooling.driver.saving') : t('pooling.driver.registerBtn')}</button>
        </form>
      ) : <>
        <section className="bf-mobile-card" style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Truck color="#246B48" /><h2 style={{ margin: 0, color: '#153C2B' }}>{t('pooling.driver.yourVehicle')}</h2></div>
          <div><strong>{profile.name || profile.full_name}</strong> · {profile.vehicle_type} · {profile.registration_number}</div>
          <div style={{ color: '#59685F', fontSize: 14 }}>{t('pooling.driver.capacity')} {Number(profile.max_capacity_kg || 0).toLocaleString()} kg · {t('pooling.driver.serviceRadius')} {profile.service_radius_km || 50} km</div>
          <div style={{ fontSize: 14 }}>{t('pooling.driver.verification')} <strong>{profile.verification_status || 'PENDING'}</strong></div>
          <div style={{ fontSize: 13, color: '#59685F' }}>{profile.last_seen_at ? `${t('pooling.driver.lastGps')} ${new Date(profile.last_seen_at).toLocaleString()}` : t('pooling.driver.noGpsYet')}</div>
          {!verified && <div style={{ padding: 10, borderRadius: 10, background: '#FFF0D5', color: '#7A4C12', fontSize: 13 }}>{t('pooling.driver.verificationRequired')}</div>}
          {profile.is_demo ? <div style={{ padding: 10, background: '#FFF0D5', color: '#7A4C12', borderRadius: 10, fontSize: 13, fontWeight: 800 }}>DEMO DRIVER · simulated status; no live GPS or tracking</div> : <button type="button" className={profile.is_online ? 'bf-mobile-btn-secondary' : 'bf-mobile-btn-primary'} disabled={saving || (!verified && !profile.is_online)} onClick={() => void setOnline(!profile.is_online)} style={{ minHeight: 44 }}>
            <Power size={17} /> {saving ? t('pooling.driver.updating') : profile.is_online ? t('pooling.driver.goOffline') : t('pooling.driver.goOnline')}
          </button>}
        </section>
        <section style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><h2 style={{ margin: 0, color: '#153C2B' }}>{t('pooling.driver.incomingRequests')}</h2><button type="button" onClick={() => void loadData()} aria-label={t('pooling.driver.refreshAria')} className="bf-mobile-btn-secondary" style={{ minHeight: 44 }}><RefreshCw size={17} /> {t('pooling.driver.refresh')}</button></div>
          {pendingRequests.length ? pendingRequests.map((request) => renderRequest(request, true)) : <div className="bf-mobile-card" style={{ color: '#59685F' }}>{t('pooling.driver.noPendingRequests')}</div>}
          {requests.filter((request) => request.status !== 'pending').map((request) => renderRequest(request, false))}
        </section>
        <section style={{ display: 'grid', gap: 10 }}>
          <h2 style={{ margin: 0, color: '#153C2B' }}>{t('pooling.driver.acceptedTrips')}</h2>
          {trips.length ? trips.map((trip) => renderRequest(trip, false)) : <div className="bf-mobile-card" style={{ color: '#59685F' }}><Clock3 size={17} /> {t('pooling.driver.noAcceptedTrips')}</div>}
        </section>
      </>}
    </main>
    <MobileBottomNav />
  </div></DesktopPageFrame>;
};

