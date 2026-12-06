import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock, RefreshCw, XCircle } from 'lucide-react';
import { MobilePageHeader } from '../../../components/mobile/ui/MobilePrimitives.js';
import { MobileBottomNav } from '../../../components/mobile/MobileBottomNav.js';
import { ApiClient } from '../../../services/apiClient.js';
import { useLanguage } from '../../../context/LanguageContext';

export const MyBookingsPage: React.FC = () => {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [bookings, setBookings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cancellingId, setCancellingId] = useState('');

  const loadBookings = useCallback(async () => {
    setError('');
    try {
      const res = await ApiClient.get<any[]>('/bookings/mine');
      if (!res.success) throw new Error(res.error?.message || t('pooling.bookings.loadError'));
      setBookings(res.data ?? []);
    } catch (err: any) {
      setError(err?.message || t('pooling.bookings.loadYourError'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBookings();
  }, [loadBookings]);

  const handleCancel = async (bookingId: string) => {
    setCancellingId(bookingId);
    setError('');
    try {
      const res = await ApiClient.post(`/bookings/${encodeURIComponent(bookingId)}/cancel`, { reason: 'FARMER_CANCELLED' });
      if (!res.success) throw new Error(res.error?.message || t('pooling.bookings.cancelError'));
      await loadBookings();
    } catch (err: any) {
      setError(err?.message || t('pooling.bookings.cancelFailed'));
    } finally {
      setCancellingId('');
    }
  };

  return (
    <div className="bf-mobile-shell" style={{ minHeight: '100vh', paddingBottom: 96 }}>
      <MobilePageHeader title={t('pooling.bookings.title')} backTo="/farmer-pooling/pools" />
      <main style={{ maxWidth: 720, margin: '0 auto', padding: 16, display: 'grid', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" onClick={() => void loadBookings()} className="bf-mobile-btn-secondary" style={{ minHeight: 40, padding: '0 12px' }}>
            <RefreshCw size={15} /> {t('pooling.bookings.refresh')}
          </button>
        </div>

        {error && <div role="alert" className="bf-mobile-card" style={{ color: '#A33D35' }}>{error}</div>}

        {loading ? (
          <div className="bf-mobile-card" style={{ padding: 24, textAlign: 'center', color: '#59685F' }}>{t('pooling.bookings.loading')}</div>
        ) : bookings.length === 0 ? (
          <div className="bf-mobile-card" style={{ padding: 24, display: 'grid', gap: 10 }}>
            <strong style={{ color: '#153C2B' }}>{t('pooling.bookings.emptyTitle')}</strong>
            <p style={{ margin: 0, color: '#59685F', fontSize: 14 }}>{t('pooling.bookings.emptyDesc')}</p>
            <button type="button" className="bf-mobile-btn-primary" onClick={() => navigate('/farmer-pooling/pools')}>{t('pooling.bookings.browsePools')}</button>
          </div>
        ) : (
          bookings.map((b) => {
            const canCancel = b.status === 'pending_payment' || b.status === 'confirmed';
            return (
              <article key={b.booking_id} className="bf-mobile-card" style={{ display: 'grid', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ color: '#153C2B' }}>{Number(b.quantity_kg).toLocaleString()} kg</strong>
                  <span style={{ borderRadius: 999, background: '#E7EFE4', padding: '4px 10px', fontSize: 12, fontWeight: 700, color: '#246B48' }}>
                    {b.status}
                  </span>
                </div>
                <div style={{ fontSize: 13, color: '#59685F' }}>{t('pooling.bookings.pickup')} {b.pickup_label || t('pooling.bookings.defaultPickup')}</div>
                <div style={{ fontSize: 13, color: '#59685F' }}>
                  {t('pooling.bookings.estAdvance')} <strong>₹{Math.round(Number(b.advance_paise || 0) / 100).toLocaleString()}</strong>
                </div>
                {b.status === 'pending_payment' && b.hold_expires_at && (
                  <div style={{ fontSize: 12, color: '#7A4C12', display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Clock size={13} /> {t('pooling.bookings.holdExpires')} {new Date(b.hold_expires_at).toLocaleTimeString()}
                  </div>
                )}
                <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                  <button type="button" className="bf-mobile-btn-secondary" style={{ flex: 1 }} onClick={() => navigate(`/farmer-pooling/pools/${encodeURIComponent(b.pool_id)}`)}>
                    {t('pooling.bookings.viewPool')}
                  </button>
                  {canCancel && (
                    <button
                      type="button"
                      disabled={cancellingId === b.booking_id}
                      onClick={() => void handleCancel(b.booking_id)}
                      className="bf-mobile-btn-secondary"
                      style={{ flex: 1, color: '#A33D35', borderColor: '#E5B4B0' }}
                    >
                      <XCircle size={15} /> {cancellingId === b.booking_id ? t('pooling.bookings.cancelling') : t('pooling.bookings.cancel')}
                    </button>
                  )}
                </div>
              </article>
            );
          })
        )}
      </main>
      <MobileBottomNav />
    </div>
  );
};
