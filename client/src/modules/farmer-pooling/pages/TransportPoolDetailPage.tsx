import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Copy, Check, MapPin, Truck, ShieldAlert } from 'lucide-react';
import { MobilePageHeader, MobileStatusChip } from '../../../components/mobile/ui/MobilePrimitives.js';
import { MobileBottomNav } from '../../../components/mobile/MobileBottomNav.js';

export const TransportPoolDetailPage: React.FC = () => {
  const { poolId } = useParams<{ poolId: string }>();
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);
  const [joinQty, setJoinQty] = useState('500');

  const handleCopy = () => {
    if (poolId && navigator.clipboard) {
      navigator.clipboard.writeText(poolId).catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="bf-mobile-shell" style={{ paddingBottom: '88px' }}>
      <MobilePageHeader title={`Pool ${poolId || ''}`} subtitle="Transport Pool Details" backTo="/farmer-pooling/pools" />

      <main style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <img
          src="/assets/images/unsplash/transport-truck.jpg"
          alt="Agricultural transport truck"
          style={{ width: '100%', height: '160px', objectFit: 'cover', borderRadius: '20px' }}
        />

        <div className="bf-mobile-card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
            <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--bf-forest-950)' }}>
              {poolId || 'Pool ID'}
            </div>
            <button type="button" className="bf-mobile-btn-secondary" style={{ minHeight: '40px', padding: '0 12px' }} onClick={handleCopy}>
              {copied ? <Check size={16} /> : <Copy size={16} />}
              <span>{copied ? 'Copied' : 'Copy ID'}</span>
            </button>
          </div>

          <MobileStatusChip label="Live Pool Lookup" tone="info" icon={<Truck size={14} />} />

          <div style={{ fontSize: '14px', color: 'var(--bf-text-muted)', lineHeight: 1.45, display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
            <MapPin size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>Authoritative capacity, transporter acceptance, and advance payment status are loaded from the backend when a pool record is active.</span>
          </div>
        </div>

        <div className="bf-mobile-card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <h2 style={{ margin: 0, fontSize: '17px', fontWeight: 800 }}>Join This Pool</h2>
          <div>
            <label style={{ display: 'block', fontSize: '14px', fontWeight: 700, marginBottom: '6px' }}>Your Quantity (kg)</label>
            <input
              type="number"
              min="50"
              value={joinQty}
              onChange={(e) => setJoinQty(e.target.value)}
              style={{ width: '100%', height: '48px', padding: '0 14px', borderRadius: '12px', border: '1px solid var(--bf-border)', fontSize: '15px', boxSizing: 'border-box' }}
            />
          </div>

          <div style={{ padding: '12px', borderRadius: '12px', backgroundColor: 'var(--bf-warning-bg)', color: 'var(--bf-warning)', fontSize: '13px', display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
            <ShieldAlert size={18} style={{ flexShrink: 0 }} />
            <span>Advance payment checkout requires an active payment provider integration. Capacity is only updated after server confirmation.</span>
          </div>

          <button type="button" className="bf-mobile-btn-primary" onClick={() => navigate('/farmer-pooling/pools')}>
            Back to All Pools
          </button>
        </div>
      </main>
      <MobileBottomNav />
    </div>
  );
};
