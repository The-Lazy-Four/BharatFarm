import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, MapPin, Plus, Search, Truck, RefreshCw } from 'lucide-react';
import { MobileBottomNav } from '../../../components/mobile/MobileBottomNav.js';
import { getSupabaseBrowserClient } from '../../../core/api/supabaseClient.js';
import { ApiClient } from '../../../services/apiClient.js';
import { FarmerPoolingService, TransportPoolDto } from '../farmerPooling.service.js';
import { RoutePreviewMap } from '../components/RoutePreviewMap.js';
import { resolveMandiCoordinates, RoutePoint } from '../routePreview.service.js';
import { DesktopPageFrame } from '../../../components/layout/DesktopPageFrame.js';
import { useLanguage } from '../../../context/LanguageContext';

const getId = (pool: TransportPoolDto) => pool.pool_id || pool.id || '';
const getCrop = (pool: TransportPoolDto) => pool.commodity || pool.crop_name || 'Crop';
const getMarket = (pool: TransportPoolDto) => pool.target_mandi || pool.destination_mandi || 'Market not set';
const getCapacity = (pool: TransportPoolDto) => {
  const total = Number(pool.target_quantity_kg ?? pool.total_required_capacity ?? 0);
  const filled = Number(pool.current_quantity_kg ?? 0);
  return { total, filled, remaining: Math.max(0, total - filled) };
};

export const SharedPoolsPage: React.FC = () => {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const mandi = searchParams.get('mandi') || '';
  const [mandiFilter, setMandiFilter] = useState(mandi);
  const [routeModalPool, setRouteModalPool] = useState<TransportPoolDto | null>(null);
  const [routeDestination, setRouteDestination] = useState<RoutePoint | null>(null);
  const [routeDestinationLoading, setRouteDestinationLoading] = useState(false);
  const [routeDestinationError, setRouteDestinationError] = useState('');
  const [tab, setTab] = useState<'nearby' | 'mine'>('nearby');
  const [poolId, setPoolId] = useState('');
  const [pools, setPools] = useState<TransportPoolDto[]>([]);
  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [manualLat, setManualLat] = useState('');
  const [manualLng, setManualLng] = useState('');
  const [manualLocationOpen, setManualLocationOpen] = useState(false);
  const [locationMessage, setLocationMessage] = useState('Checking your location for nearby pools…');
  const [page, setPage] = useState(1);
  const [totalPools, setTotalPools] = useState(0);
  const [commodityFilter, setCommodityFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [cancellingPoolId, setCancellingPoolId] = useState('');

  const loadPools = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = tab === 'mine'
        ? await FarmerPoolingService.getMyPools(page, 20)
        : await FarmerPoolingService.getPools({ ...(location || {}), page, pageSize: 20, mandi: mandiFilter, commodity: commodityFilter, date: dateFilter });
      setPools(result.pools);
      setTotalPools(result.total);
    } catch (err: any) {
      setError(err?.message || t('pooling.sharedPools.loadError'));
    } finally {
      setLoading(false);
    }
  }, [tab, location, page, mandiFilter, commodityFilter, dateFilter]);

  useEffect(() => { void loadPools(); }, [loadPools]);

  useEffect(() => {
    if (tab !== 'nearby' || !navigator.geolocation) {
      if (tab === 'nearby') { setLocationMessage('Location is unavailable. Enter coordinates to find nearby pools; West Bengal pools remain available below.'); setManualLocationOpen(true); }
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const next = { lat: position.coords.latitude, lng: position.coords.longitude };
        setLocation(next); setManualLat(String(next.lat)); setManualLng(String(next.lng));
        setLocationMessage('Nearby pools use your current GPS. Exact coordinates are not shown to other farmers.');
      },
      () => { setLocationMessage('Location permission was not granted. Enter coordinates manually to find nearby pools; West Bengal pools remain available below.'); setManualLocationOpen(true); },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
    );
  }, [tab]);

  useEffect(() => {
    if (tab !== 'nearby') return;
    const poll = window.setInterval(() => { if (document.visibilityState === 'visible') void loadPools(); }, 10_000);
    return () => window.clearInterval(poll);
  }, [tab, loadPools]);

  useEffect(() => {
    if (tab !== 'nearby') return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    const channel = supabase
      .channel('public:transport_pools:open')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'transport_pools' },
        (payload) => {
          const incoming = payload.new as TransportPoolDto;
          if (incoming) void loadPools();
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'transport_pools' },
        (payload) => {
          if (payload.new) void loadPools();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [tab, loadPools]);

  const visiblePools = useMemo(() => {
    if (tab === 'mine') return pools;
    const q = mandiFilter.trim().toLocaleLowerCase();
    return pools.filter((pool) => !q || getMarket(pool).toLocaleLowerCase().includes(q));
  }, [pools, mandiFilter, tab]);
  const nearbyPools = visiblePools.filter((pool) => pool.distance_km !== null && pool.distance_km !== undefined && pool.distance_km <= 50);
  const otherPools = location ? visiblePools.filter((pool) => pool.distance_km !== null && pool.distance_km !== undefined && pool.distance_km > 50) : visiblePools;

  const renderPool = (pool: TransportPoolDto) => {
    const id = getId(pool);
    const cap = getCapacity(pool);
    const pct = cap.total > 0 ? Math.min(100, Math.round((cap.filled / cap.total) * 100)) : 0;
    const isOpen = ['open', 'open_for_joining'].includes(String(pool.pool_status || '').toLowerCase()) && cap.remaining > 0;
    return <article key={id} className="bf-mobile-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
        <div><div style={{ fontSize: 12, color: '#59685F', fontWeight: 700 }}>POOL {id.slice(0, 8).toUpperCase()}</div><h2 style={{ margin: '4px 0 0', fontSize: 20, color: '#153C2B' }}>{getCrop(pool)}</h2></div>
        <span style={{ borderRadius: 999, background: '#E7EFE4', padding: '5px 9px', fontSize: 12, fontWeight: 800, color: '#246B48' }}>{String(pool.pool_status || 'OPEN').toUpperCase()}</span>
      </div>
      <div style={{ display: 'grid', gap: 4, fontSize: 14, color: '#59685F' }}>
        <div>Pickup: <strong style={{ color: '#1B2A21' }}>{pool.pickup_area || 'Not specified'}</strong></div>
        <div>Destination: <strong style={{ color: '#1B2A21' }}>{getMarket(pool)}{pool.target_district ? `, ${pool.target_district}` : ''}</strong></div>
        <div>Departure: <strong style={{ color: '#1B2A21' }}>{pool.transport_date || 'Not confirmed yet'} · Not confirmed yet</strong></div>
        {pool.distance_km != null && <div>{pool.distance_km} km straight-line from your location</div>}
      </div>
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}><span style={{ color: '#59685F' }}>Capacity filled</span><strong>{pct}%</strong></div>
        <div aria-label={`${pct}% of pool capacity filled`} style={{ height: 8, background: '#E7EFE4', borderRadius: 99, overflow: 'hidden' }}><div style={{ width: `${pct}%`, height: '100%', background: '#246B48', borderRadius: 99 }} /></div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, fontSize: 13, color: '#59685F' }}><span>{cap.filled.toLocaleString()} kg joined</span><strong style={{ color: '#153C2B' }}>{cap.remaining.toLocaleString()} kg available</strong></div>
      </div>
      {pool.my_booking && <div style={{ padding: 9, borderRadius: 9, background: '#E7EFE4', fontSize: 13 }}>Your join: {Number(pool.my_booking.quantity_kg || 0).toLocaleString()} kg · {String(pool.my_booking.status || 'JOINED').toUpperCase()}</div>}
      <div style={{ display: 'flex', gap: 9 }}>
        <button type="button" className="bf-mobile-btn-secondary" style={{ flex: 1 }} onClick={() => navigate(`/farmer-pooling/pools/${encodeURIComponent(id)}`)}>Details</button>
        <button type="button" className="bf-mobile-btn-secondary" style={{ flex: 1, whiteSpace: 'nowrap' }} onClick={() => { setRouteModalPool(pool); setRouteDestination(null); setRouteDestinationError(''); setRouteDestinationLoading(true); const market = getMarket(pool); const district = pool.target_district || ''; const state = pool.target_state || 'West Bengal'; void resolveMandiCoordinates(market, district, state).then((coords) => setRouteDestination({ label: [market, district, state].filter(Boolean).join(', '), ...coords })).catch((err: any) => setRouteDestinationError(err?.message || 'Could not locate the selected market.')).finally(() => setRouteDestinationLoading(false)); }}>View Route</button>
        {tab === 'nearby' && <button type="button" className="bf-mobile-btn-primary" disabled={!isOpen} style={{ flex: 1, padding: '0 10px', whiteSpace: 'nowrap', opacity: isOpen ? 1 : .55 }} onClick={() => void joinPool(id)}>{isOpen ? 'Join pool' : cap.remaining <= 0 ? 'Full' : 'Not open'} <ArrowRight size={16} /></button>}
        {tab === 'mine' && !['cancelled', 'completed'].includes(String(pool.pool_status || '').toLowerCase()) && (
          <button
            type="button"
            className="bf-mobile-btn-secondary"
            disabled={cancellingPoolId === id}
            style={{ flex: 1, color: '#A33D35', borderColor: '#E5B4B0', opacity: cancellingPoolId === id ? .6 : 1 }}
            onClick={async () => {
              setError('');
              setSuccess('');
              setCancellingPoolId(id);
              try {
                const res = await ApiClient.post(`/pools/${encodeURIComponent(id)}/cancel`, {});
                if (!res.success) {
                  setError(res.error?.message || 'Could not cancel pool.');
                  return;
                }
                setSuccess('Pool cancelled. Joined farmers have been released; any paid bookings are flagged for refund follow-up.');
                await loadPools();
              } catch (err: any) {
                setError(err?.message || 'Could not cancel pool. Please try again.');
              } finally {
                setCancellingPoolId('');
              }
            }}
          >
            {cancellingPoolId === id ? t('pooling.sharedPools.cancelling') : t('pooling.sharedPools.cancelPool')}
          </button>
        )}
      </div>
    </article>;
  };

  const applyManualLocation = () => {
    const lat = Number(manualLat); const lng = Number(manualLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) { setError('Enter valid latitude and longitude.'); return; }
    setError(''); setLocation({ lat, lng }); setLocationMessage('Nearby pools use the location you entered.'); setManualLocationOpen(false); setPage(1);
  };

  const openPool = () => {
    const id = poolId.trim();
    if (id) navigate(`/farmer-pooling/pools/${encodeURIComponent(id)}`);
  };

  const joinPool = async (id: string) => {
    setSuccess('');
    try {
      const listings = await FarmerPoolingService.getMyListings();
      if (listings.length === 0) {
        navigate('/farmer/listings');
        return;
      }
      navigate(`/farmer-pooling/pools/${encodeURIComponent(id)}`, { state: { showJoin: true } });
    } catch (err: any) {
      setError(err?.message || 'Your available crop listings could not be checked.');
    }
  };

  return (
    <DesktopPageFrame className="bf-transport-shell"><div className="bf-mobile-shell bf-transport-page" style={{ minHeight: '100vh', paddingBottom: 92 }}>
      <header className="bf-transport-hero" style={{ position: 'relative', minHeight: 212, overflow: 'hidden', color: '#fff', background: '#153C2B' }}>
        <img src="/assets/images/unsplash/transport-truck.jpg" alt="Produce truck travelling along a rural road" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: .56 }} />
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(13,43,29,.94), rgba(13,43,29,.3))' }} />
        <div style={{ position: 'relative', padding: '26px 18px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700, color: '#E4EDD8' }}><Truck size={17} /> FARMER TRANSPORT</div>
          <h1 style={{ fontSize: 31, lineHeight: 1.08, margin: '15px 0 7px', fontWeight: 800 }}>Move together.<br />Spend less.</h1>
          <p style={{ margin: 0, fontSize: 14, color: '#F4F5E9' }}>Find an open pool or organize a shared trip.</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="bf-mobile-btn-primary" style={{ marginTop: 15, background: '#D39A3C', color: '#1B2A21' }} onClick={() => navigate(mandi ? `/farmer-pooling/create?mandi=${encodeURIComponent(mandi)}` : '/farmer-pooling/create')}><Plus size={18} /> Create a pool</button>
            <button type="button" className="bf-mobile-btn-secondary" style={{ marginTop: 15, color: '#fff', borderColor: 'rgba(255,255,255,.7)', background: 'transparent' }} onClick={() => navigate('/driver/dashboard')}>Driver dashboard</button>
          </div>
        </div>
      </header>

      <main style={{ padding: '17px 16px', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <section className="bf-mobile-card" style={{ padding: '12px 14px', background: '#F2F7F3', border: '1px solid #CFE0D4' }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: '#153C2B', letterSpacing: '0.03em', textTransform: 'uppercase' }}>
            AI Logistics &amp; Route Optimizer
          </div>
          <p style={{ margin: '4px 0 0', fontSize: 13, lineHeight: 1.45, color: '#354A3E' }}>
            Analyzes farmer crop loads, transport costs, spoilage risk, and vehicle capacity to match you with the best mandi and shared transport pool.
          </p>
        </section>

        <form onSubmit={(event) => { event.preventDefault(); openPool(); }} className="bf-mobile-card" style={{ display: 'flex', gap: 9, padding: 10 }}>
          <Search size={20} color="#59685F" style={{ flex: 'none', alignSelf: 'center', marginLeft: 4 }} />
          <input aria-label="Search by Pool ID" value={poolId} onChange={(event) => setPoolId(event.target.value)} placeholder="Enter Pool ID" style={{ border: 0, outline: 0, minWidth: 0, flex: 1, background: 'transparent', fontSize: 15 }} />
          <button type="submit" className="bf-mobile-btn-primary" style={{ minHeight: 42, padding: '0 14px' }}>Find</button>
        </form>

        {mandi && <div className="bf-mobile-card" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '11px 14px', color: '#153C2B', fontWeight: 700 }}><MapPin size={17} /> Pools going to {mandi}<button type="button" onClick={() => navigate('/farmer-pooling/pools')} style={{ marginLeft: 'auto', border: 0, background: 'transparent', color: '#246B48', fontWeight: 700 }}>Clear</button></div>}

        <div style={{ display: 'flex', gap: 8, borderBottom: '1px solid #DCE3D9' }}>
          {([['nearby', mandi ? 'Market pools' : 'Open pools'], ['mine', 'My pools']] as const).map(([value, label]) => (
            <button key={value} type="button" onClick={() => setTab(value)} style={{ border: 0, borderBottom: tab === value ? '3px solid #246B48' : '3px solid transparent', background: 'transparent', padding: '11px 13px', color: tab === value ? '#153C2B' : '#59685F', fontWeight: 800, fontSize: 14 }}>{label}</button>
          ))}
          <button type="button" aria-label="Refresh pools" onClick={() => void loadPools()} style={{ marginLeft: 'auto', border: 0, background: 'transparent', color: '#246B48' }}><RefreshCw size={18} /></button>
        </div>

        <p style={{ margin: '-7px 0 0', color: '#59685F', fontSize: 13 }}>Pool distances and vehicle quotations appear when confirmed by the transport service.</p>
        {tab === 'nearby' && <section className="bf-mobile-card" style={{ display: 'grid', gap: 10 }}>
          <div style={{ color: '#59685F', fontSize: 13 }}>{locationMessage}</div>
          <button type="button" className="bf-mobile-btn-secondary" onClick={() => setManualLocationOpen((open) => !open)}>{manualLocationOpen ? 'Hide manual location' : 'Choose location manually'}</button>
          {manualLocationOpen && <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8 }}>
            <input aria-label="Latitude" inputMode="decimal" placeholder="Latitude" value={manualLat} onChange={(event) => setManualLat(event.target.value)} style={{ minWidth: 0, height: 42, border: '1px solid #DCE3D9', borderRadius: 8, padding: '0 8px' }} />
            <input aria-label="Longitude" inputMode="decimal" placeholder="Longitude" value={manualLng} onChange={(event) => setManualLng(event.target.value)} style={{ minWidth: 0, height: 42, border: '1px solid #DCE3D9', borderRadius: 8, padding: '0 8px' }} />
            <button type="button" className="bf-mobile-btn-primary" onClick={applyManualLocation}>Use</button>
          </div>}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <input aria-label="Filter by mandi" placeholder="Filter by mandi" value={mandiFilter} onChange={(event) => { setMandiFilter(event.target.value); setPage(1); }} style={{ height: 42, border: '1px solid #DCE3D9', borderRadius: 8, padding: '0 8px' }} />
            <select aria-label="Filter by commodity" value={commodityFilter} onChange={(event) => { setCommodityFilter(event.target.value); setPage(1); }} style={{ height: 42, border: '1px solid #DCE3D9', borderRadius: 8, padding: '0 8px', background: '#fff' }}><option value="">All commodities</option>{[...new Set(pools.map((pool) => getCrop(pool)))].map((crop) => <option key={crop} value={crop}>{crop}</option>)}</select>
            <input aria-label="Filter by departure date" type="date" value={dateFilter} onChange={(event) => { setDateFilter(event.target.value); setPage(1); }} style={{ height: 42, border: '1px solid #DCE3D9', borderRadius: 8, padding: '0 8px' }} />
          </div>
        </section>}
        {error && <div role="alert" className="bf-mobile-card" style={{ color: '#A33D35' }}>{error}</div>}
        {success && <div role="status" className="bf-mobile-card" style={{ color: '#246B48' }}>{success}</div>}
        {loading ? <div className="bf-mobile-card" style={{ textAlign: 'center', padding: 28, color: '#59685F' }}>Loading transport pools…</div> : tab === 'mine' ? visiblePools.length === 0 ? (
          <div className="bf-mobile-card" style={{ padding: 22 }}>
            <h2 style={{ margin: '0 0 7px', color: '#153C2B', fontSize: 20 }}>{tab === 'mine' ? 'No pools yet' : 'No open pools found'}</h2>
            <p style={{ margin: '0 0 16px', color: '#59685F', lineHeight: 1.45 }}>{mandi ? `There are no listed pools for ${mandi} yet.` : 'Create a pool to organize transport for your harvest.'}</p>
            <button type="button" className="bf-mobile-btn-primary" onClick={() => navigate(mandi ? `/farmer-pooling/create?mandi=${encodeURIComponent(mandi)}` : '/farmer-pooling/create')}>Create a pool <ArrowRight size={17} /></button>
          </div>
        ) : visiblePools.map(renderPool) : <>
          <section style={{ display: 'grid', gap: 10 }}><h2 style={{ margin: 0, color: '#153C2B' }}>Nearby pools · within 50 km</h2>{nearbyPools.length ? nearbyPools.map(renderPool) : <div className="bf-mobile-card" style={{ color: '#59685F' }}>{location ? 'No open pools within 50 km.' : 'Share or enter a location to see nearby pools.'}</div>}</section>
          <section style={{ display: 'grid', gap: 10 }}><h2 style={{ margin: 0, color: '#153C2B' }}>Other pools across West Bengal</h2>{otherPools.length ? otherPools.map(renderPool) : <div className="bf-mobile-card" style={{ color: '#59685F' }}>{location ? 'No pools outside 50 km on this page.' : 'No other eligible open pools on this page.'}</div>}</section>
        </>}
        {totalPools > 20 && <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12 }}><button type="button" className="bf-mobile-btn-secondary" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button><span>Page {page} · {totalPools} pools</span><button type="button" className="bf-mobile-btn-secondary" disabled={page * 20 >= totalPools} onClick={() => setPage((value) => value + 1)}>Next</button></div>}
      </main>
      <MobileBottomNav />
      {routeModalPool && <RoutePreviewMap
        pickup={{ label: 'Haldia Pickup', latitude: 22.0538, longitude: 88.0768, source: 'default' }}
        destination={routeDestination}
        destinationLabel={[getMarket(routeModalPool), routeModalPool.target_district, routeModalPool.target_state || 'West Bengal'].filter(Boolean).join(', ')}
        destinationLoading={routeDestinationLoading}
        destinationError={routeDestinationError}
        onRetryPickup={() => { const market = getMarket(routeModalPool); const district = routeModalPool.target_district || ''; const state = routeModalPool.target_state || 'West Bengal'; setRouteDestinationError(''); setRouteDestinationLoading(true); void resolveMandiCoordinates(market, district, state).then((coords) => setRouteDestination({ label: [market, district, state].filter(Boolean).join(', '), ...coords })).catch((err: any) => setRouteDestinationError(err?.message || 'Could not locate the selected market.')).finally(() => setRouteDestinationLoading(false)); }}
        onClose={() => { setRouteModalPool(null); setRouteDestination(null); }}
      />}
    </div></DesktopPageFrame>
  );
};
