import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Check, Copy, MapPin, Truck, Users, Clock } from 'lucide-react';
import { MobilePageHeader } from '../../../components/mobile/ui/MobilePrimitives.js';
import { MobileBottomNav } from '../../../components/mobile/MobileBottomNav.js';
import { FarmerPoolingService, TransportPoolDetailDto } from '../farmerPooling.service.js';
import { usePoolRealtime } from '../hooks/usePoolRealtime.js';
import { JoinPoolSheet } from '../components/JoinPoolSheet.js';
import { TransportRouteMap } from '../components/TransportRouteMap.js';
import { demoDriverWorkflow } from '../demoDriverWorkflow.js';
import { useLanguage } from '../../../context/LanguageContext';

const TIMELINE_STEPS = [
  { key: 'created', labelKey: 'pooling.poolDetail.stepCreated' },
  { key: 'confirmed', labelKey: 'pooling.poolDetail.stepDriverAccepted' },
  { key: 'open_for_joining', labelKey: 'pooling.poolDetail.stepOpenForJoining' },
  { key: 'full', labelKey: 'pooling.poolDetail.stepFull' },
  { key: 'in_transit', labelKey: 'pooling.poolDetail.stepInTransit' },
  { key: 'completed', labelKey: 'pooling.poolDetail.stepDelivered' },
];

export const TransportPoolDetailPage: React.FC = () => {
  const { t } = useLanguage();
  const { poolId: id = '' } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [detail, setDetail] = useState<TransportPoolDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [showJoinSheet, setShowJoinSheet] = useState(false);
  const [vehicleConfirmed, setVehicleConfirmed] = useState(false);
  const [demoDriverRefresh, setDemoDriverRefresh] = useState(0);
  const [routeConfirmed, setRouteConfirmed] = useState(false);
  const openMap = searchParams.get('map') === '1';

  const loadDetail = useCallback(async () => {
    if (!id) return;
    setError('');
    try {
      const data = await FarmerPoolingService.getPool(id);
      setDetail(data);
    } catch (err: any) {
      setError(err?.message || t('pooling.poolDetail.loadError'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    const poll = window.setInterval(() => { if (document.visibilityState === 'visible') void loadDetail(); }, 10_000);
    return () => window.clearInterval(poll);
  }, [loadDetail]);

  useEffect(() => {
    const refresh = () => setDemoDriverRefresh((value) => value + 1);
    window.addEventListener('storage', refresh);
    const poll = window.setInterval(refresh, 1500);
    return () => { window.removeEventListener('storage', refresh); window.clearInterval(poll); };
  }, []);

  const handleRtUpdate = useCallback(
    (updated: any) => {
      const updatedId = updated?.pool_id || updated?.id;
      if (updatedId && updatedId === id) {
        setDetail((prev) => (prev ? { ...prev, pool: { ...prev.pool, ...updated } } : prev));
      }
    },
    [id]
  );

  const realtimeStatus = usePoolRealtime({
    enabled: Boolean(id),
    onInsert: handleRtUpdate,
    onUpdate: handleRtUpdate,
    onReconnect: loadDetail,
  });

  if (loading) {
    return (
      <div className="bf-mobile-shell" style={{ minHeight: '100vh', paddingBottom: 96 }}>
        <MobilePageHeader title={t('pooling.poolDetail.pageTitle')} backTo="/farmer-pooling/pools" />
        <main style={{ maxWidth: 720, margin: '0 auto', padding: 16 }}>
          <div className="bf-mobile-card" style={{ padding: 28, textAlign: 'center', color: '#59685F' }}>
            {t('pooling.poolDetail.loading')}
          </div>
        </main>
        <MobileBottomNav />
      </div>
    );
  }

  if (error || !detail?.pool) {
    return (
      <div className="bf-mobile-shell" style={{ minHeight: '100vh', paddingBottom: 96 }}>
        <MobilePageHeader title={t('pooling.poolDetail.pageTitle')} backTo="/farmer-pooling/pools" />
        <main style={{ maxWidth: 720, margin: '0 auto', padding: 16, display: 'grid', gap: 12 }}>
          <div role="alert" className="bf-mobile-card" style={{ color: '#A33D35' }}>
            {error || t('pooling.poolDetail.notFound')}
          </div>
          <button type="button" className="bf-mobile-btn-secondary" onClick={() => void loadDetail()}>
            {t('pooling.poolDetail.retry')}
          </button>
        </main>
        <MobileBottomNav />
      </div>
    );
  }

  const p: any = detail.pool;
  const bulkId: string = p.bulk_id || '';
  const isLegacy = !bulkId;
  const poolUniqueId: string = String(p.pool_id || p.id || id);
  const status = String(p.status || p.pool_status || 'awaiting_driver').toLowerCase();
  const totalKg = Number(p.total_required_capacity ?? p.target_quantity_kg ?? 0);
  const remainingKg = Number(p.available_capacity ?? Math.max(0, totalKg - Number(p.current_quantity_kg ?? 0)));
  const bookedKg = Math.max(0, totalKg - remainingKg);
  const mandiName = p.target_mandi || p.destination_mandi || p.origin_location?.mandi || 'Mandi not set';
  const estCostInr = Number(p.estimated_cost_inr || Math.max(1200, totalKg * 2));
  const estPerKg = totalKg > 0 ? Number((estCostInr / totalKg).toFixed(2)) : 2;
  const exampleAdvance = Math.round(500 * estPerKg * 0.25);
  const selectedDriver: any = detail.selected_driver;
  const demoAssignment = demoDriverWorkflow.getAcceptedForPool(id);
  void demoDriverRefresh;
  const assignedDriver = selectedDriver || demoAssignment?.driver || null;
  const driverRequests: any[] = detail.driver_requests ?? [];
  const visibleDriverRequests: any[] = [...driverRequests, ...demoDriverWorkflow.getRequests().filter((request) => request.pool_id === id)];

  const copyBulkId = () => {
    if (!poolUniqueId) return;
    void navigator.clipboard?.writeText(poolUniqueId);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const isJoinable = ['open_for_joining', 'open'].includes(status) && remainingKg > 0;
  let actionLabel = t('pooling.poolDetail.joinPool');
  let actionDisabled = false;
  if (status === 'awaiting_driver') {
    actionLabel = t('pooling.poolDetail.waitingForDriver');
    actionDisabled = true;
  } else if (status === 'full' || remainingKg <= 0) {
    actionLabel = t('pooling.poolDetail.poolFull');
    actionDisabled = true;
  } else if (status === 'cancelled' || status === 'rejected') {
    actionLabel = t('pooling.poolDetail.poolClosed');
    actionDisabled = true;
  }

  return (
    <div className="bf-mobile-shell" style={{ minHeight: '100vh', paddingBottom: 110 }}>
      <MobilePageHeader title={bulkId || t('pooling.poolDetail.legacyPool')} subtitle={p.commodity || p.crop_name || 'Crop'} backTo="/farmer-pooling/pools" />

      <main style={{ maxWidth: 720, margin: '0 auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Header Summary */}
        <section className="bf-mobile-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 12, color: '#59685F', fontWeight: 700 }}>{isLegacy ? t('pooling.poolDetail.legacyPoolId') : t('pooling.poolDetail.bulkId')}</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
              <strong style={{ fontSize: 18, color: '#153C2B' }}>{bulkId || `${t('pooling.poolDetail.legacyPool')} · ${poolUniqueId}`}</strong>
              {poolUniqueId && (
                <button type="button" onClick={copyBulkId} aria-label={t('pooling.poolDetail.copyBulkIdAria')} style={{ border: '1px solid #DCE3D9', background: '#fff', borderRadius: 8, padding: '4px 8px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
                  {copied ? <Check size={14} color="#246B48" /> : <Copy size={14} />} {copied ? t('pooling.poolDetail.copied') : t('pooling.poolDetail.copyPoolId')}
                </button>
              )}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: realtimeStatus === 'live' ? '#246B48' : '#7A4C12' }}>
              ● {realtimeStatus === 'live' ? t('pooling.poolDetail.live') : realtimeStatus === 'reconnecting' ? t('pooling.poolDetail.reconnecting') : t('pooling.poolDetail.offline')}
            </span>
            <span style={{ borderRadius: 999, background: '#E7EFE4', padding: '5px 10px', fontSize: 12, fontWeight: 800, color: '#246B48' }}>
              {status}
            </span>
          </div>
        </section>

        {/* Route Card */}
        <section className="bf-mobile-card" style={{ display: 'grid', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, color: '#153C2B' }}>
            <MapPin size={18} color="#246B48" /> {t('pooling.poolDetail.routeTitle')}
          </div>
          <div style={{ fontSize: 14, color: '#59685F' }}>
            {t('pooling.poolDetail.pickupArea')} <strong style={{ color: '#1B2A21' }}>{p.pickup_area || p.origin_location?.pickup_label || t('pooling.poolDetail.notSpecified')}</strong>
          </div>
          <div style={{ fontSize: 14, color: '#59685F' }}>
            {t('pooling.poolDetail.destinationMandi')} <strong style={{ color: '#1B2A21' }}>{mandiName}</strong>
          </div>
          {p.transport_date && (
            <div style={{ fontSize: 14, color: '#59685F' }}>
              {t('pooling.poolDetail.transportDate')} <strong style={{ color: '#1B2A21' }}>{p.transport_date}</strong>
            </div>
          )}
          <div style={{ fontSize: 14, color: '#59685F' }}>{t('pooling.poolDetail.expectedDeparture')} <strong style={{ color: '#1B2A21' }}>{t('pooling.poolDetail.notConfirmed')}</strong></div>
          {p.road_distance_km ? (
            <div style={{ fontSize: 13, color: '#246B48', fontWeight: 600 }}>
              {p.road_distance_km} {t('pooling.poolDetail.kmByRoad')} {p.road_duration_min ? `· ~${p.road_duration_min} ${t('pooling.poolDetail.min')}` : ''}
            </div>
          ) : (
            <div style={{ fontSize: 13, color: '#59685F' }}>{t('pooling.poolDetail.distancePending')}</div>
          )}
        </section>

        {/* Capacity Card */}
        <section id="pool-next-step" className="bf-mobile-card" style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ color: '#153C2B' }}>{t('pooling.poolDetail.capacityTitle')}</strong>
            <span style={{ fontSize: 13, color: '#59685F', display: 'flex', alignItems: 'center', gap: 4 }}>
              <Users size={14} /> {bookedKg > 0 ? `${bookedKg.toLocaleString()} ${t('pooling.poolDetail.kgJoined')}` : `${detail.members?.length ?? 1} ${t('pooling.poolDetail.farmersJoined')}`}
            </span>
          </div>
          <div style={{ height: 10, background: '#E7EFE4', borderRadius: 99, overflow: 'hidden' }}>
            <div style={{ width: `${totalKg > 0 ? Math.min(100, Math.round((bookedKg / totalKg) * 100)) : 0}%`, height: '100%', background: '#246B48' }} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, fontSize: 13 }}>
            <div><span style={{ color: '#59685F' }}>{t('pooling.poolDetail.total')}</span><br /><strong>{totalKg.toLocaleString()} kg</strong></div>
            <div><span style={{ color: '#59685F' }}>{t('pooling.poolDetail.booked')}</span><br /><strong>{bookedKg.toLocaleString()} kg</strong></div>
            <div><span style={{ color: '#59685F' }}>{t('pooling.poolDetail.remaining')}</span><br /><strong style={{ color: '#246B48' }}>{remainingKg.toLocaleString()} kg</strong></div>
          </div>
          {detail.my_booking && <div style={{ padding: 10, borderRadius: 9, background: '#E7EFE4', color: '#153C2B', fontSize: 13 }}>
            {t('pooling.poolDetail.yourJoin')} <strong>{Number(detail.my_booking.quantity_kg || 0).toLocaleString()} kg</strong> · {t('pooling.poolDetail.membership')} <strong>{String(detail.my_booking.status || 'JOINED').toUpperCase()}</strong> · {t('pooling.poolDetail.bookingId')} {detail.my_booking.booking_id}
          </div>}
        </section>

        {/* Estimated Cost Card */}
        <section className="bf-mobile-card" style={{ display: 'grid', gap: 6 }}>
          <strong style={{ color: '#153C2B' }}>{t('pooling.poolDetail.estCostTitle')}</strong>
          <div style={{ fontSize: 14, color: '#1B2A21' }}>
            <strong>₹{estPerKg}/kg</strong> ({t('pooling.poolDetail.estimated')}) · {t('pooling.poolDetail.advanceNote')}
          </div>
          <div style={{ fontSize: 13, color: '#59685F' }}>
            {t('pooling.poolDetail.examplePrefix')} <strong>₹{exampleAdvance.toLocaleString()}</strong> {t('pooling.poolDetail.exampleSuffix')}
          </div>
        </section>

        {/* Driver Card */}
        <section className="bf-mobile-card" style={{ display: 'grid', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, color: '#153C2B' }}>
            <Truck size={18} color="#246B48" /> {t('pooling.poolDetail.driverVehicleTitle')}
          </div>
          {assignedDriver ? <>
            <strong style={{ color: '#153C2B' }}>{assignedDriver.name || assignedDriver.full_name}</strong>
            <div style={{ fontSize: 14, color: '#1B2A21' }}>{assignedDriver.vehicle_type} · {assignedDriver.registration_number}</div>
            <div style={{ fontSize: 14, color: '#59685F' }}>{t('pooling.poolDetail.capacity')} {Number(assignedDriver.max_capacity_kg || 0).toLocaleString()} kg · {assignedDriver.verification_status || t('pooling.poolDetail.accepted')}</div>
            {(assignedDriver.is_demo || demoAssignment) && <div style={{ padding: 8, background: '#FFF0D5', color: '#7A4C12', borderRadius: 8, fontSize: 12, fontWeight: 800 }}>DEMO DRIVER · simulated assignment; no live tracking</div>}
            {!vehicleConfirmed && <button type="button" className="bf-mobile-btn-primary" onClick={() => setVehicleConfirmed(true)}>{t('pooling.poolDetail.confirmVehicleMap')}</button>}
          </> : <div style={{ fontSize: 14, color: '#7A4C12' }}>{status === 'awaiting_driver' ? t('pooling.poolDetail.waitingDriverAccept') : t('pooling.poolDetail.noDriverAssigned')}</div>}
          {import.meta.env.DEV && !assignedDriver && visibleDriverRequests.filter((request) => String(request.driver_id).startsWith('dev-driver-')).map((request) => <a key={request.request_id} href={`/driver/dashboard?demoDriver=${encodeURIComponent(request.driver_id)}`} style={{ color: '#246B48', fontWeight: 700 }}>Open {request.driver?.name || request.driver_id} · DEMO DRIVER dashboard</a>)}
          {visibleDriverRequests.length > 0 && <div style={{ display: 'grid', gap: 6, marginTop: 6 }}>
            <strong style={{ color: '#153C2B', fontSize: 14 }}>{t('pooling.poolDetail.driverRequestStatus')}</strong>
            {visibleDriverRequests.map((request) => <div key={request.request_id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13, color: '#59685F' }}>
              <span>{request.driver?.name || request.driver?.full_name || 'Driver'} · {request.driver?.vehicle_type || 'Vehicle'}</span>
              <strong style={{ color: request.status === 'accepted' ? '#246B48' : '#59685F' }}>{({ pending: 'Pending', accepted: 'Accepted', rejected: 'Rejected', taken: 'Already taken', expired: 'Expired' } as Record<string, string>)[request.status] || request.status}</strong>
            </div>)}
          </div>}
        </section>

        {(openMap || (assignedDriver && vehicleConfirmed)) && p.origin_location?.latitude != null && p.origin_location?.longitude != null && <TransportRouteMap poolId={id} onConfirmRoute={() => { setRouteConfirmed(true); document.getElementById('pool-next-step')?.scrollIntoView({ behavior: 'smooth' }); }} />}
        {routeConfirmed && <section className="bf-mobile-card" role="status" style={{ borderColor: '#246B48', color: '#153C2B' }}><strong>{t('pooling.poolDetail.routeConfirmedTitle')}</strong><div>{t('pooling.poolDetail.routeConfirmedDesc')}</div></section>}

        {/* Timeline */}
        <section className="bf-mobile-card" style={{ display: 'grid', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, color: '#153C2B' }}>
            <Clock size={16} color="#246B48" /> {t('pooling.poolDetail.timelineTitle')}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {TIMELINE_STEPS.map((st) => {
              const active = status === st.key;
              return (
                <span key={st.key} style={{ fontSize: 12, padding: '4px 10px', borderRadius: 999, background: active ? '#246B48' : '#F0EEE5', color: active ? '#fff' : '#59685F', fontWeight: active ? 700 : 500 }}>
                  {t(st.labelKey)}
                </span>
              );
            })}
          </div>
        </section>
      </main>

      {/* Sticky Bottom Action Bar */}
      <div style={{ position: 'fixed', bottom: 64, left: 0, right: 0, padding: '10px 16px', background: 'rgba(255,253,248,0.96)', borderTop: '1px solid #DCE3D9' }}>
        <div style={{ maxWidth: 720, margin: '0 auto' }}>
          <button
            type="button"
            className="bf-mobile-btn-primary"
            disabled={actionDisabled || !isJoinable}
            style={{ width: '100%', opacity: isJoinable ? 1 : 0.65 }}
            onClick={() => setShowJoinSheet(true)}
          >
            {actionLabel}
          </button>
        </div>
      </div>

      {showJoinSheet && (
        <JoinPoolSheet
          poolId={id}
          commodity={p.commodity || p.crop_name || ''}
          remainingKg={remainingKg}
          estPerKg={estPerKg}
          onClose={() => setShowJoinSheet(false)}
          onConfirmed={() => void loadDetail()}
        />
      )}

      <MobileBottomNav />
    </div>
  );
};
