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

const TIMELINE_STEPS = [
  { key: 'created', label: 'Created' },
  { key: 'confirmed', label: 'Driver accepted' },
  { key: 'open_for_joining', label: 'Open for joining' },
  { key: 'full', label: 'Full' },
  { key: 'in_transit', label: 'In transit' },
  { key: 'completed', label: 'Delivered' },
];

export const TransportPoolDetailPage: React.FC = () => {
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
      setError(err?.message || 'Could not load transport pool.');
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
        <MobilePageHeader title="Transport pool" backTo="/farmer-pooling/pools" />
        <main style={{ maxWidth: 720, margin: '0 auto', padding: 16 }}>
          <div className="bf-mobile-card" style={{ padding: 28, textAlign: 'center', color: '#59685F' }}>
            Loading pool details…
          </div>
        </main>
        <MobileBottomNav />
      </div>
    );
  }

  if (error || !detail?.pool) {
    return (
      <div className="bf-mobile-shell" style={{ minHeight: '100vh', paddingBottom: 96 }}>
        <MobilePageHeader title="Transport pool" backTo="/farmer-pooling/pools" />
        <main style={{ maxWidth: 720, margin: '0 auto', padding: 16, display: 'grid', gap: 12 }}>
          <div role="alert" className="bf-mobile-card" style={{ color: '#A33D35' }}>
            {error || 'Pool not found'}
          </div>
          <button type="button" className="bf-mobile-btn-secondary" onClick={() => void loadDetail()}>
            Retry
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
  let actionLabel = 'Join pool';
  let actionDisabled = false;
  if (status === 'awaiting_driver') {
    actionLabel = 'Waiting for a driver to accept';
    actionDisabled = true;
  } else if (status === 'full' || remainingKg <= 0) {
    actionLabel = 'Pool is full';
    actionDisabled = true;
  } else if (status === 'cancelled' || status === 'rejected') {
    actionLabel = 'Pool closed';
    actionDisabled = true;
  }

  return (
    <div className="bf-mobile-shell" style={{ minHeight: '100vh', paddingBottom: 110 }}>
      <MobilePageHeader title={bulkId || 'Legacy pool'} subtitle={p.commodity || p.crop_name || 'Crop'} backTo="/farmer-pooling/pools" />

      <main style={{ maxWidth: 720, margin: '0 auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Header Summary */}
        <section className="bf-mobile-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 12, color: '#59685F', fontWeight: 700 }}>{isLegacy ? 'LEGACY POOL ID' : 'BULK ID'}</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
              <strong style={{ fontSize: 18, color: '#153C2B' }}>{bulkId || `Legacy pool · ${poolUniqueId}`}</strong>
              {poolUniqueId && (
                <button type="button" onClick={copyBulkId} aria-label="Copy Bulk ID" style={{ border: '1px solid #DCE3D9', background: '#fff', borderRadius: 8, padding: '4px 8px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
                  {copied ? <Check size={14} color="#246B48" /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy pool ID'}
                </button>
              )}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: realtimeStatus === 'live' ? '#246B48' : '#7A4C12' }}>
              ● {realtimeStatus === 'live' ? 'Live' : realtimeStatus === 'reconnecting' ? 'Reconnecting…' : 'Offline'}
            </span>
            <span style={{ borderRadius: 999, background: '#E7EFE4', padding: '5px 10px', fontSize: 12, fontWeight: 800, color: '#246B48' }}>
              {status}
            </span>
          </div>
        </section>

        {/* Route Card */}
        <section className="bf-mobile-card" style={{ display: 'grid', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, color: '#153C2B' }}>
            <MapPin size={18} color="#246B48" /> Route
          </div>
          <div style={{ fontSize: 14, color: '#59685F' }}>
            Pickup area: <strong style={{ color: '#1B2A21' }}>{p.pickup_area || p.origin_location?.pickup_label || 'Not specified'}</strong>
          </div>
          <div style={{ fontSize: 14, color: '#59685F' }}>
            Destination Mandi: <strong style={{ color: '#1B2A21' }}>{mandiName}</strong>
          </div>
          {p.transport_date && (
            <div style={{ fontSize: 14, color: '#59685F' }}>
              Transport Date: <strong style={{ color: '#1B2A21' }}>{p.transport_date}</strong>
            </div>
          )}
          <div style={{ fontSize: 14, color: '#59685F' }}>Expected vehicle departure time: <strong style={{ color: '#1B2A21' }}>Not confirmed yet</strong></div>
          {p.road_distance_km ? (
            <div style={{ fontSize: 13, color: '#246B48', fontWeight: 600 }}>
              {p.road_distance_km} km by road {p.road_duration_min ? `· ~${p.road_duration_min} min` : ''}
            </div>
          ) : (
            <div style={{ fontSize: 13, color: '#59685F' }}>Distance: approx. straight-line pending road check</div>
          )}
        </section>

        {/* Capacity Card */}
        <section id="pool-next-step" className="bf-mobile-card" style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ color: '#153C2B' }}>Capacity</strong>
            <span style={{ fontSize: 13, color: '#59685F', display: 'flex', alignItems: 'center', gap: 4 }}>
              <Users size={14} /> {bookedKg > 0 ? `${bookedKg.toLocaleString()} kg joined` : `${detail.members?.length ?? 1} farmer(s) joined`}
            </span>
          </div>
          <div style={{ height: 10, background: '#E7EFE4', borderRadius: 99, overflow: 'hidden' }}>
            <div style={{ width: `${totalKg > 0 ? Math.min(100, Math.round((bookedKg / totalKg) * 100)) : 0}%`, height: '100%', background: '#246B48' }} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, fontSize: 13 }}>
            <div><span style={{ color: '#59685F' }}>Total</span><br /><strong>{totalKg.toLocaleString()} kg</strong></div>
            <div><span style={{ color: '#59685F' }}>Booked</span><br /><strong>{bookedKg.toLocaleString()} kg</strong></div>
            <div><span style={{ color: '#59685F' }}>Remaining</span><br /><strong style={{ color: '#246B48' }}>{remainingKg.toLocaleString()} kg</strong></div>
          </div>
          {detail.my_booking && <div style={{ padding: 10, borderRadius: 9, background: '#E7EFE4', color: '#153C2B', fontSize: 13 }}>
            Your join: <strong>{Number(detail.my_booking.quantity_kg || 0).toLocaleString()} kg</strong> · Membership: <strong>{String(detail.my_booking.status || 'JOINED').toUpperCase()}</strong> · Booking ID: {detail.my_booking.booking_id}
          </div>}
        </section>

        {/* Estimated Cost Card */}
        <section className="bf-mobile-card" style={{ display: 'grid', gap: 6 }}>
          <strong style={{ color: '#153C2B' }}>Estimated Cost</strong>
          <div style={{ fontSize: 14, color: '#1B2A21' }}>
            <strong>₹{estPerKg}/kg</strong> (Estimated) · 25% advance on booking
          </div>
          <div style={{ fontSize: 13, color: '#59685F' }}>
            Example: 500 kg = <strong>₹{exampleAdvance.toLocaleString()}</strong> Estimated advance now, balance payable later.
          </div>
        </section>

        {/* Driver Card */}
        <section className="bf-mobile-card" style={{ display: 'grid', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, color: '#153C2B' }}>
            <Truck size={18} color="#246B48" /> Driver & Vehicle
          </div>
          {assignedDriver ? <>
            <strong style={{ color: '#153C2B' }}>{assignedDriver.name || assignedDriver.full_name}</strong>
            <div style={{ fontSize: 14, color: '#1B2A21' }}>{assignedDriver.vehicle_type} · {assignedDriver.registration_number}</div>
            <div style={{ fontSize: 14, color: '#59685F' }}>Capacity {Number(assignedDriver.max_capacity_kg || 0).toLocaleString()} kg · {assignedDriver.verification_status || 'Accepted'}</div>
            {(assignedDriver.is_demo || demoAssignment) && <div style={{ padding: 8, background: '#FFF0D5', color: '#7A4C12', borderRadius: 8, fontSize: 12, fontWeight: 800 }}>DEMO DRIVER · simulated assignment; no live tracking</div>}
            {!vehicleConfirmed && <button type="button" className="bf-mobile-btn-primary" onClick={() => setVehicleConfirmed(true)}>Confirm vehicle & open satellite map</button>}
          </> : <div style={{ fontSize: 14, color: '#7A4C12' }}>{status === 'awaiting_driver' ? 'Waiting for a nearby driver to accept.' : 'No driver has been assigned.'}</div>}
          {import.meta.env.DEV && !assignedDriver && visibleDriverRequests.filter((request) => String(request.driver_id).startsWith('dev-driver-')).map((request) => <a key={request.request_id} href={`/driver/dashboard?demoDriver=${encodeURIComponent(request.driver_id)}`} style={{ color: '#246B48', fontWeight: 700 }}>Open {request.driver?.name || request.driver_id} · DEMO DRIVER dashboard</a>)}
          {visibleDriverRequests.length > 0 && <div style={{ display: 'grid', gap: 6, marginTop: 6 }}>
            <strong style={{ color: '#153C2B', fontSize: 14 }}>Driver request status</strong>
            {visibleDriverRequests.map((request) => <div key={request.request_id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13, color: '#59685F' }}>
              <span>{request.driver?.name || request.driver?.full_name || 'Driver'} · {request.driver?.vehicle_type || 'Vehicle'}</span>
              <strong style={{ color: request.status === 'accepted' ? '#246B48' : '#59685F' }}>{({ pending: 'Pending', accepted: 'Accepted', rejected: 'Rejected', taken: 'Already taken', expired: 'Expired' } as Record<string, string>)[request.status] || request.status}</strong>
            </div>)}
          </div>}
        </section>

        {(openMap || (assignedDriver && vehicleConfirmed)) && p.origin_location?.latitude != null && p.origin_location?.longitude != null && <TransportRouteMap poolId={id} onConfirmRoute={() => { setRouteConfirmed(true); document.getElementById('pool-next-step')?.scrollIntoView({ behavior: 'smooth' }); }} />}
        {routeConfirmed && <section className="bf-mobile-card" role="status" style={{ borderColor: '#246B48', color: '#153C2B' }}><strong>Route confirmed.</strong><div>Continue with the pool details and farmer joining below.</div></section>}

        {/* Timeline */}
        <section className="bf-mobile-card" style={{ display: 'grid', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, color: '#153C2B' }}>
            <Clock size={16} color="#246B48" /> Pool Timeline
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {TIMELINE_STEPS.map((st) => {
              const active = status === st.key;
              return (
                <span key={st.key} style={{ fontSize: 12, padding: '4px 10px', borderRadius: 999, background: active ? '#246B48' : '#F0EEE5', color: active ? '#fff' : '#59685F', fontWeight: active ? 700 : 500 }}>
                  {st.label}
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
