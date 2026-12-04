import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, Check, Copy, MapPin, Package, Truck } from 'lucide-react';
import { MobilePageHeader, MobileStatusChip } from '../../../components/mobile/ui/MobilePrimitives.js';
import { MobileBottomNav } from '../../../components/mobile/MobileBottomNav.js';
import { CropListingDto, FarmerPoolingService, TransportPoolDetailDto } from '../farmerPooling.service.js';
import { useAuth } from '../../../context/AuthContext.js';
import { DesktopPageFrame } from '../../../components/layout/DesktopPageFrame.js';

export const TransportPoolDetailPage: React.FC = () => {
  const { poolId = '' } = useParams<{ poolId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [detail, setDetail] = useState<TransportPoolDetailDto | null>(null);
  const [listings, setListings] = useState<CropListingDto[]>([]);
  const [joinSelectionOpen, setJoinSelectionOpen] = useState(false);
  const [selectedListing, setSelectedListing] = useState('');
  const [quantityKg, setQuantityKg] = useState('');
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [booking, setBooking] = useState(false);
  const [selectedQuotationId, setSelectedQuotationId] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try { setDetail(await FarmerPoolingService.getPool(poolId)); }
    catch (err: any) { setError(err?.message || 'Pool details are unavailable.'); }
    finally { setLoading(false); }
  }, [poolId]);
  useEffect(() => { void load(); }, [load]);

  const pool = detail?.pool;
  const total = Number(pool?.target_quantity_kg ?? pool?.total_required_capacity ?? 0);
  const filled = Number(pool?.current_quantity_kg ?? 0);
  const remaining = Math.max(0, total - filled);
  const chosen = useMemo(() => listings.find((listing) => (listing.listing_id || listing.id) === selectedListing), [listings, selectedListing]);
  const chosenAvailable = Number(chosen?.remaining_quantity_kg ?? chosen?.quantity_kg ?? chosen?.available_quantity_kg ?? 0);

  const showJoin = async () => {
    setError('');
    try {
      const available = (await FarmerPoolingService.getMyListings()).filter((listing) => (listing.status || listing.listing_status || 'AVAILABLE') === 'AVAILABLE');
      setJoinSelectionOpen(true);
      setListings(available);
      if (available.length) {
        setSelectedListing(available[0].listing_id || available[0].id || '');
        setQuantityKg(String(Math.min(remaining, Number(available[0].remaining_quantity_kg ?? available[0].quantity_kg ?? available[0].available_quantity_kg ?? 0))));
      }
    } catch (err: any) { setError(err?.message || 'Could not load available crop listings.'); }
  };

  const submitJoin = async () => {
    const qty = Number(quantityKg);
    if (!selectedListing || !Number.isFinite(qty) || qty <= 0 || qty > chosenAvailable || qty > remaining) {
      setError('Enter a quantity within your listing amount and the pool’s available capacity.');
      return;
    }
    setJoining(true); setError(''); setSuccess('');
    try {
      await FarmerPoolingService.joinPool(poolId, selectedListing, qty);
      setSuccess('Your crop listing has joined this pool.');
      setListings([]);
      await load();
    } catch (err: any) { setError(err?.message || 'Could not join this pool.'); }
    finally { setJoining(false); }
  };

  const confirmPool = async () => {
    setConfirming(true); setError(''); setSuccess('');
    try {
      await FarmerPoolingService.confirmPool(poolId);
      setSuccess('Pool confirmed. Transporters can now submit quotations.');
      await load();
    } catch (err: any) { setError(err?.message || 'Could not confirm this pool.'); }
    finally { setConfirming(false); }
  };

  const bookSelectedTransporter = async () => {
    if (!selectedQuotationId) return;
    setBooking(true); setError(''); setSuccess('');
    try {
      await FarmerPoolingService.bookTransporter(poolId, selectedQuotationId, total || 5000);
      setSuccess('Transporter booking confirmed.');
      await load();
    } catch (err: any) { setError(err?.message || 'Could not book this transporter.'); }
    finally { setBooking(false); }
  };

  const copyId = async () => {
    try { await navigator.clipboard.writeText(poolId); setCopied(true); window.setTimeout(() => setCopied(false), 1800); }
    catch { setError('Could not copy the Pool ID on this device.'); }
  };

  return <DesktopPageFrame className="bf-transport-shell"><div className="bf-mobile-shell bf-transport-page" style={{ minHeight: '100vh', paddingBottom: 90 }}>
    <MobilePageHeader title="Transport pool" subtitle="Pool details" backTo="/farmer-pooling/pools" />
    <main className="bf-transport-detail-layout" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 15 }}>
      <img src="/assets/images/unsplash/transport-truck.jpg" alt="Produce truck on a rural road" style={{ width: '100%', height: 145, objectFit: 'cover', borderRadius: 18 }} />
      {loading && <div className="bf-mobile-card">Loading pool details…</div>}
      {error && <div role="alert" className="bf-mobile-card" style={{ color: '#A33D35' }}>{error}</div>}
      {success && <div role="status" className="bf-mobile-card" style={{ color: '#246B48' }}>{success}</div>}
      {pool && <>
        <section className="bf-mobile-card" style={{ display: 'grid', gap: 13 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}><div><div style={{ fontSize: 12, color: '#59685F', fontWeight: 800 }}>POOL ID</div><h1 style={{ margin: '4px 0 0', fontSize: 20, color: '#153C2B', overflowWrap: 'anywhere' }}>{poolId}</h1></div><button type="button" className="bf-mobile-btn-secondary" style={{ minHeight: 40, padding: '0 12px' }} onClick={() => void copyId()}>{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? 'Copied' : 'Copy'}</button></div>
          <MobileStatusChip label={pool.pool_status || 'OPEN'} tone={pool.pool_status === 'OPEN' ? 'success' : 'neutral'} icon={<Truck size={14} />} />
          <h2 style={{ margin: 0, color: '#153C2B', fontSize: 22 }}>{pool.commodity || pool.crop_name || 'Shared crop load'}</h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#59685F' }}><MapPin size={17} /><span>Destination: <strong style={{ color: '#1B2A21' }}>{pool.target_mandi || pool.destination_mandi || 'Not specified'}</strong></span></div>
          <div><div style={{ height: 8, borderRadius: 99, background: '#E7EFE4', overflow: 'hidden' }}><div style={{ height: '100%', width: `${total ? Math.min(100, (filled / total) * 100) : 0}%`, background: '#246B48' }} /></div><div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 7, fontSize: 13, color: '#59685F' }}><span>{filled.toLocaleString()} kg joined</span><strong style={{ color: '#153C2B', textAlign: 'right' }}>{remaining.toLocaleString()} kg available</strong></div></div>
          <p style={{ margin: 0, fontSize: 13, color: '#59685F' }}>Pickup route, vehicle type, and fare are shown after transporter confirmation and quotations.</p>
          {pool.organizer_user_id === user?.id && pool.pool_status === 'OPEN' && <button type="button" className="bf-mobile-btn-primary" disabled={confirming} onClick={() => void confirmPool()}>{confirming ? 'Confirming…' : 'Confirm pool and request quotes'} <ArrowRight size={17} /></button>}
        </section>

        {pool.pool_status === 'OPEN' && remaining > 0 && <section className="bf-mobile-card" style={{ display: 'grid', gap: 12 }}>
          <h2 style={{ margin: 0, color: '#153C2B', fontSize: 19 }}>Join this pool</h2>
          {!joinSelectionOpen ? <><p style={{ margin: 0, color: '#59685F', fontSize: 14 }}>Joining uses one of your available crop listings.</p><button type="button" className="bf-mobile-btn-primary" onClick={() => void showJoin()}>Choose a crop listing <ArrowRight size={17} /></button><button type="button" className="bf-mobile-btn-secondary" onClick={() => navigate('/farmer/listings')}>Create crop listing</button></> : listings.length === 0 ? <div style={{ display: 'grid', gap: 10 }}><p style={{ margin: 0 }}>No available listing was found. Create one before joining.</p><button type="button" className="bf-mobile-btn-secondary" onClick={() => navigate('/farmer/listings')}>Create crop listing</button></div> : <>
              <label style={{ fontWeight: 700, fontSize: 14 }}>Available crop listing<select value={selectedListing} onChange={(event) => { setSelectedListing(event.target.value); const listing = listings.find((item) => (item.listing_id || item.id) === event.target.value); const qty = Number(listing?.remaining_quantity_kg ?? listing?.quantity_kg ?? listing?.available_quantity_kg ?? 0); setQuantityKg(String(Math.min(remaining, qty))); }} style={{ display: 'block', width: '100%', marginTop: 6, minHeight: 48, borderRadius: 12, border: '1px solid #DCE3D9', padding: '0 10px', background: '#fff' }}>{listings.map((listing) => <option key={listing.listing_id || listing.id} value={listing.listing_id || listing.id}>{listing.commodity || listing.crop_name} · {Number(listing.remaining_quantity_kg ?? listing.quantity_kg ?? listing.available_quantity_kg ?? 0).toLocaleString()} kg</option>)}</select></label>
              <label style={{ fontWeight: 700, fontSize: 14 }}>Quantity to join (kg)<input type="number" min="1" max={Math.min(chosenAvailable, remaining)} value={quantityKg} onChange={(event) => setQuantityKg(event.target.value)} style={{ display: 'block', width: '100%', marginTop: 6, minHeight: 48, borderRadius: 12, border: '1px solid #DCE3D9', padding: '0 10px', boxSizing: 'border-box' }} /></label>
              <button type="button" className="bf-mobile-btn-primary" disabled={joining} onClick={() => void submitJoin()}>{joining ? 'Joining…' : 'Join pool'} <ArrowRight size={17} /></button>
            </>}
        </section>}
        {detail?.quotations?.length ? <section className="bf-mobile-card" style={{ display: 'grid', gap: 10 }}><h2 style={{ margin: 0, color: '#153C2B' }}>Transporter quotations</h2>{detail.quotations.map((quotation, index) => {
          const quoteId = String(quotation.id || '');
          const selectable = pool.pool_status === 'CONFIRMED' && quotation.quotation_status === 'SUBMITTED' && Boolean(quoteId);
          return <label key={quoteId || index} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: 12, border: `1px solid ${selectedQuotationId === quoteId ? '#246B48' : '#DCE3D9'}`, borderRadius: 12, background: selectedQuotationId === quoteId ? '#E7EFE4' : '#FFFDF8' }}>
            {selectable && <input type="radio" name="transport-quotation" checked={selectedQuotationId === quoteId} onChange={() => setSelectedQuotationId(quoteId)} />}
            <span style={{ flex: 1 }}><strong style={{ color: '#153C2B' }}>Transporter {String(quotation.provider_id || '').slice(0, 8) || 'quote'}</strong><div style={{ marginTop: 4, fontSize: 13, color: '#59685F' }}>Vehicle {String(quotation.vehicle_id || 'details pending').slice(0, 12)}</div>{Boolean(quotation.estimated_pickup_date) && <div style={{ fontSize: 13, color: '#59685F' }}>Pickup {String(quotation.estimated_pickup_date)}</div>}</span>
            <strong style={{ color: '#246B48', whiteSpace: 'nowrap' }}>₹{Number(quotation.total_fare_inr || 0).toLocaleString('en-IN')}</strong>
          </label>;
        })}{pool.pool_status === 'CONFIRMED' && pool.organizer_user_id === user?.id && <button type="button" className="bf-mobile-btn-primary" disabled={!selectedQuotationId || booking} onClick={() => void bookSelectedTransporter()}>{booking ? 'Booking…' : 'Choose this transporter'} <ArrowRight size={17} /></button>}</section> : pool.pool_status === 'CONFIRMED' ? <section className="bf-mobile-card"><h2 style={{ margin: '0 0 5px', color: '#153C2B', fontSize: 18 }}>Waiting for transporter quotations</h2><p style={{ margin: 0, color: '#59685F', fontSize: 14 }}>No submitted quotes are available yet. Refresh this page to check again.</p><button type="button" className="bf-mobile-btn-secondary" style={{ marginTop: 12 }} onClick={() => void load()}>Refresh quotations</button></section> : null}
      </>}
      {!loading && !pool && !error && <div className="bf-mobile-card">Pool not found.</div>}
      <button type="button" className="bf-mobile-btn-secondary" onClick={() => navigate('/farmer-pooling/pools')}><Package size={17} /> All transport pools</button>
    </main><MobileBottomNav />
  </div></DesktopPageFrame>;
};
