import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, MapPin, Plus, Search, Truck, RefreshCw } from 'lucide-react';
import { MobileBottomNav } from '../../../components/mobile/MobileBottomNav.js';
import { getSupabaseBrowserClient } from '../../../core/api/supabaseClient.js';
import { FarmerPoolingService, TransportPoolDto } from '../farmerPooling.service.js';
import { DesktopPageFrame } from '../../../components/layout/DesktopPageFrame.js';

const getId = (pool: TransportPoolDto) => pool.pool_id || pool.id || '';
const getCrop = (pool: TransportPoolDto) => pool.commodity || pool.crop_name || 'Crop';
const getMarket = (pool: TransportPoolDto) => pool.target_mandi || pool.destination_mandi || 'Market not set';
const getCapacity = (pool: TransportPoolDto) => {
  const total = Number(pool.target_quantity_kg ?? pool.total_required_capacity ?? 0);
  const filled = Number(pool.current_quantity_kg ?? 0);
  return { total, filled, remaining: Math.max(0, total - filled) };
};

export const SharedPoolsPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const mandi = searchParams.get('mandi') || '';
  const [tab, setTab] = useState<'nearby' | 'mine'>('nearby');
  const [poolId, setPoolId] = useState('');
  const [pools, setPools] = useState<TransportPoolDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadPools = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setPools(tab === 'mine' ? await FarmerPoolingService.getMyPools() : await FarmerPoolingService.getPools());
    } catch (err: any) {
      setError(err?.message || 'Transport pools could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => { void loadPools(); }, [loadPools]);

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
          if (!incoming || (incoming.pool_status && incoming.pool_status !== 'OPEN')) return;
          const incomingId = getId(incoming);
          if (!incomingId) return;

          setPools((prev) => {
            if (prev.some((p) => getId(p) === incomingId)) return prev;
            return [incoming, ...prev];
          });
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'transport_pools' },
        (payload) => {
          const updated = payload.new as TransportPoolDto;
          const updatedId = getId(updated);
          if (!updatedId) return;

          setPools((prev) => {
            if (updated.pool_status && updated.pool_status !== 'OPEN') {
              return prev.filter((p) => getId(p) !== updatedId);
            }
            const exists = prev.some((p) => getId(p) === updatedId);
            if (!exists) return [updated, ...prev];
            return prev.map((p) => (getId(p) === updatedId ? { ...p, ...updated } : p));
          });
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [tab]);

  const visiblePools = useMemo(() => {
    const q = mandi.trim().toLocaleLowerCase();
    return pools.filter((pool) => !q || getMarket(pool).toLocaleLowerCase().includes(q));
  }, [pools, mandi]);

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
        {error && <div role="alert" className="bf-mobile-card" style={{ color: '#A33D35' }}>{error}</div>}
        {success && <div role="status" className="bf-mobile-card" style={{ color: '#246B48' }}>{success}</div>}
        {loading ? <div className="bf-mobile-card" style={{ textAlign: 'center', padding: 28, color: '#59685F' }}>Loading transport pools…</div> : visiblePools.length === 0 ? (
          <div className="bf-mobile-card" style={{ padding: 22 }}>
            <h2 style={{ margin: '0 0 7px', color: '#153C2B', fontSize: 20 }}>{tab === 'mine' ? 'No pools yet' : 'No open pools found'}</h2>
            <p style={{ margin: '0 0 16px', color: '#59685F', lineHeight: 1.45 }}>{mandi ? `There are no listed pools for ${mandi} yet.` : 'Create a pool to organize transport for your harvest.'}</p>
            <button type="button" className="bf-mobile-btn-primary" onClick={() => navigate(mandi ? `/farmer-pooling/create?mandi=${encodeURIComponent(mandi)}` : '/farmer-pooling/create')}>Create a pool <ArrowRight size={17} /></button>
          </div>
        ) : visiblePools.map((pool) => {
          const id = getId(pool);
          const cap = getCapacity(pool);
          const pct = cap.total > 0 ? Math.min(100, Math.round((cap.filled / cap.total) * 100)) : 0;
          return (
            <article key={id} className="bf-mobile-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
                <div><div style={{ fontSize: 12, color: '#59685F', fontWeight: 700 }}>POOL {id.slice(0, 8).toUpperCase()}</div><h2 style={{ margin: '4px 0 0', fontSize: 20, color: '#153C2B' }}>{getCrop(pool)}</h2></div>
                <span style={{ borderRadius: 999, background: '#E7EFE4', padding: '5px 9px', fontSize: 12, fontWeight: 800, color: '#246B48' }}>{pool.pool_status || 'OPEN'}</span>
              </div>
              <div style={{ display: 'flex', gap: 7, alignItems: 'center', fontSize: 14, color: '#59685F' }}><MapPin size={16} /> Destination: <strong style={{ color: '#1B2A21' }}>{getMarket(pool)}</strong></div>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}><span style={{ color: '#59685F' }}>Capacity filled</span><strong>{pct}%</strong></div>
                <div aria-label={`${pct}% of pool capacity filled`} style={{ height: 8, background: '#E7EFE4', borderRadius: 99, overflow: 'hidden' }}><div style={{ width: `${pct}%`, height: '100%', background: '#246B48', borderRadius: 99 }} /></div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, fontSize: 13, color: '#59685F' }}><span>{cap.filled.toLocaleString()} kg filled</span><strong style={{ color: '#153C2B' }}>{cap.remaining.toLocaleString()} kg available</strong></div>
              </div>
              <div style={{ display: 'flex', gap: 9 }}>
                <button type="button" className="bf-mobile-btn-secondary" style={{ flex: 1 }} onClick={() => navigate(`/farmer-pooling/pools/${encodeURIComponent(id)}`)}>Details</button>
                <button type="button" className="bf-mobile-btn-primary" style={{ flex: 1, padding: '0 10px', whiteSpace: 'nowrap' }} onClick={() => void joinPool(id)}>Join pool <ArrowRight size={16} /></button>
              </div>
            </article>
          );
        })}
      </main>
      <MobileBottomNav />
    </div></DesktopPageFrame>
  );
};
