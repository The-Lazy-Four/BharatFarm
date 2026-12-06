import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MapPin, RefreshCw, Truck, Users } from 'lucide-react';
import { Card } from '../../components/ui/Card.js';
import { FarmerPoolingService, TransportPoolDto, TransportPoolDetailDto } from '../../modules/farmer-pooling/farmerPooling.service.js';

const poolId = (pool: TransportPoolDto) => String(pool.pool_id || pool.id || '');
const poolName = (pool: TransportPoolDto) => pool.commodity || pool.crop_name || 'Transport pool';
const destination = (pool: TransportPoolDto) => [pool.target_mandi || pool.destination_mandi, pool.target_district, pool.target_state].filter(Boolean).join(', ') || 'Destination not set';
const status = (pool: TransportPoolDto) => String(pool.pool_status || 'OPEN').replace(/_/g, ' ').toUpperCase();
const dateLabel = (value: unknown) => value ? new Date(String(value)).toLocaleString() : 'Not confirmed';

export const OrdersDeliveryPage: React.FC = () => {
  const navigate = useNavigate();
  const [pools, setPools] = useState<TransportPoolDto[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState<TransportPoolDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState('');

  const loadPools = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const result = await FarmerPoolingService.getMyPools(1, 50);
      setPools(result.pools);
      setSelectedId((current) => current && result.pools.some((pool) => poolId(pool) === current) ? current : poolId(result.pools[0] || {}));
    } catch (err) { setError(err instanceof Error ? err.message : 'Your transport pools could not be loaded.'); setPools([]); }
    finally { setLoading(false); }
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    if (!id) { setDetail(null); return; }
    setDetailLoading(true);
    try { setDetail(await FarmerPoolingService.getPool(id)); }
    catch (err) { setError(err instanceof Error ? err.message : 'Pool details could not be loaded.'); }
    finally { setDetailLoading(false); }
  }, []);

  useEffect(() => { void loadPools(); }, [loadPools]);
  useEffect(() => { void loadDetail(selectedId); }, [loadDetail, selectedId]);
  useEffect(() => { const timer = window.setInterval(() => { if (document.visibilityState === 'visible') { void loadPools(); if (selectedId) void loadDetail(selectedId); } }, 10_000); return () => window.clearInterval(timer); }, [loadPools, loadDetail, selectedId]);

  const selectedPool = useMemo(() => pools.find((pool) => poolId(pool) === selectedId) || null, [pools, selectedId]);
  const selectedDetailPool = detail?.pool || selectedPool;
  const pool: any = selectedDetailPool;
  const totalKg = Number(pool?.total_required_capacity ?? pool?.target_quantity_kg ?? 0);
  const remainingKg = Number(pool?.available_capacity ?? Math.max(0, totalKg - Number(pool?.current_quantity_kg ?? 0)));
  const joinedKg = Number(pool?.joined_quantity_kg ?? Math.max(0, totalKg - remainingKg));

  return <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', maxWidth: 1280, margin: '0 auto' }}>
    <div className="page-header-banner"><div><span className="badge badge-primary" style={{ marginBottom: '0.35rem' }}>Shared Transport Tracking</span><h1 style={{ fontSize: '1.75rem', fontWeight: 700, color: '#FFFFFF' }}>My Pools &amp; Transport Updates</h1><p style={{ color: 'rgba(255,255,255,0.85)', fontSize: '0.9rem', marginTop: '0.2rem' }}>Live details for pools you created or joined. No sample orders are shown.</p></div><button type="button" onClick={() => void loadPools()} style={{ alignSelf: 'flex-start', border: '1px solid rgba(255,255,255,.45)', background: 'transparent', color: '#fff', borderRadius: 10, padding: '9px 12px', display: 'inline-flex', gap: 7, alignItems: 'center', fontWeight: 700 }}><RefreshCw size={16} /> Refresh</button></div>
    {error && <div role="alert" className="alert-warning">{error}</div>}
    {loading ? <Card title="Your transport pools"><p>Loading your real pool updates…</p></Card> : pools.length === 0 ? <Card title="Your transport pools"><div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)' }}><Truck size={34} /><h3>No created or joined pools yet</h3><p>Create or join a pool from Live Mandi to see its live status here.</p><button type="button" onClick={() => navigate('/sih/smart-mandi?tab=sell')} className="button button-primary">Open Live Mandi</button></div></Card> : <div className="grid-dashboard"><div className="col-span-6"><Card title="Created & joined pools" subtitle="Select a pool to view its latest capacity and transport details."><div style={{ display: 'grid', gap: 12 }}>{pools.map((item) => { const id = poolId(item); const total = Number(item.target_quantity_kg ?? item.total_required_capacity ?? 0); const remaining = Number(item.available_capacity ?? 0); return <button type="button" key={id} onClick={() => setSelectedId(id)} style={{ textAlign: 'left', padding: 16, borderRadius: 12, border: selectedId === id ? '2px solid #17613B' : '1px solid var(--border-default)', background: selectedId === id ? '#F0F7EF' : '#fff', cursor: 'pointer' }}><div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}><strong>{poolName(item)}</strong><span className="badge badge-success">{status(item)}</span></div><p style={{ margin: '8px 0 0', color: 'var(--text-muted)' }}>{item.pickup_area || 'Pickup not set'} → {destination(item)}</p><p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>{Math.max(0, total - remaining).toLocaleString()} kg joined · {remaining.toLocaleString()} kg left</p></button>; })}</div></Card></div><div className="col-span-6"><Card title={selectedDetailPool ? `${poolName(selectedDetailPool)} · Pool details` : 'Pool details'} subtitle={detailLoading ? 'Refreshing live pool information…' : 'Information from your transport pool records.'}>{selectedDetailPool && <div style={{ display: 'grid', gap: 12 }}><div className="inset-stat"><span className="stat-label">POOL STATUS</span><strong>{status(selectedDetailPool)}</strong></div><div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 10 }}><div className="inset-stat"><span className="stat-label">JOINED FARMERS</span><strong><Users size={15} style={{ verticalAlign: 'middle' }} /> {detail?.members?.length ?? 'Loading'}</strong></div><div className="inset-stat"><span className="stat-label">VEHICLE CAPACITY LEFT</span><strong>{remainingKg.toLocaleString()} kg</strong></div></div><div className="inset-stat"><span className="stat-label">TOTAL / JOINED QUANTITY</span><strong>{totalKg.toLocaleString()} kg / {joinedKg.toLocaleString()} kg</strong></div><div className="inset-stat"><span className="stat-label">PICKUP &amp; DESTINATION</span><p>{pool.pickup_area || 'Pickup not set'} → {destination(selectedDetailPool)}</p></div><div className="inset-stat"><span className="stat-label">TRANSPORT DATE</span><p>{dateLabel(pool.transport_date)}</p></div><div className="inset-stat"><span className="stat-label">POOL CLOSING / DEPARTURE WINDOW</span><p>{dateLabel(pool.departure_window_end || pool.departure_window?.end || pool.departure_window?.to)}</p></div>{detail?.my_booking && <div className="inset-stat"><span className="stat-label">YOUR JOIN</span><p>{Number(detail.my_booking.quantity_kg || 0).toLocaleString()} kg · {String(detail.my_booking.status || 'JOINED').toUpperCase()}</p></div>}<div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}><button type="button" className="button button-primary" onClick={() => navigate(`/farmer-pooling/pools/${encodeURIComponent(selectedId)}`)}><MapPin size={16} /> Open pool map &amp; details</button><button type="button" className="button button-secondary" onClick={() => void loadDetail(selectedId)}>Refresh pool</button></div></div>}</Card></div></div>}
  </div>;
};
