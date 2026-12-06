import React, { useEffect, useMemo, useState } from 'react';
import { X, CheckCircle2 } from 'lucide-react';
import { CropListingDto, FarmerPoolingService } from '../farmerPooling.service.js';
import { ApiClient } from '../../../services/apiClient.js';
import { useLanguage } from '../../../context/LanguageContext';
import './JoinPoolSheet.css';

/** Match harmless casing/spacing and common singular/plural crop-name differences. */
const cropKey = (value: unknown): string => {
  const normalized = String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ');
  if (normalized.endsWith('ies')) return `${normalized.slice(0, -3)}y`;
  if (normalized.endsWith('oes')) return normalized.slice(0, -2);
  if (normalized.endsWith('s') && !normalized.endsWith('ss')) return normalized.slice(0, -1);
  return normalized;
};

interface JoinPoolSheetProps {
  poolId: string;
  commodity: string;
  remainingKg: number;
  estPerKg: number;
  onClose: () => void;
  onConfirmed: () => void;
}

export const JoinPoolSheet: React.FC<JoinPoolSheetProps> = ({
  poolId,
  commodity,
  remainingKg,
  estPerKg,
  onClose,
  onConfirmed,
}) => {
  const { t } = useLanguage();
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5 | 6>(1);
  const [listings, setListings] = useState<CropListingDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedListingId, setSelectedListingId] = useState('');
  const [quantityKg, setQuantityKg] = useState('');
  const [pickupLabel, setPickupLabel] = useState('');
  const [note, setNote] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey] = useState(() =>
    typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `join_${Date.now()}`
  );
  const [booking, setBooking] = useState<any>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    FarmerPoolingService.getMyListings()
      .then((data) => {
        if (!active) return;
        const eligible = data.filter((item) => {
          const st = String(item.status || item.listing_status || '').trim().toUpperCase();
          const rem = Number(item.remaining_quantity_kg ?? item.available_quantity_kg ?? item.quantity_kg ?? 0);
          const crop = cropKey(item.commodity || item.crop_name);
          return (st === 'ACTIVE' || st === 'PARTIALLY_ALLOCATED' || st === 'AVAILABLE') && Number.isFinite(rem) && rem > 0 && (!commodity || crop === cropKey(commodity));
        });
        setListings(eligible);
      })
      .catch((err: any) => {
        if (active) setError(err?.message || t('pooling.joinPool.loadError'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [commodity]);

  const selectedListing = useMemo(
    () => listings.find((l) => (l.listing_id || l.id) === selectedListingId) || null,
    [listings, selectedListingId]
  );

  const maxAllowedKg = useMemo(() => {
    const listingRem = Number(selectedListing?.remaining_quantity_kg ?? selectedListing?.available_quantity_kg ?? selectedListing?.quantity_kg ?? 0);
    return Math.min(listingRem, remainingKg);
  }, [selectedListing, remainingKg]);

  const qtyNum = Number(quantityKg) || 0;
  const estTotalInr = Math.round(qtyNum * estPerKg);

  const handleDemoJoin = async () => {
    if (!selectedListing || qtyNum <= 0 || qtyNum > maxAllowedKg || !acceptedTerms) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await ApiClient.post<any>(`/pools/${encodeURIComponent(poolId)}/join-demo`, {
        listingId: selectedListing.listing_id || selectedListing.id,
        quantityKg: qtyNum,
        pickupLabel: pickupLabel || selectedListing.pickup_location || t('pooling.joinPool.defaultPickup'),
        note,
        idempotencyKey,
        demoJoinConfirmed: true,
      });
      if (!res.success || !res.data) {
        throw new Error(res.error?.message || t('pooling.joinPool.joinError'));
      }
      setBooking(res.data);
      setStep(6);
      onConfirmed();
    } catch (err: any) {
      setError(err?.message || t('pooling.joinPool.joinError'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bf-join-pool-overlay" style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(13,43,29,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div className="bf-join-pool-dialog" role="dialog" aria-modal="true" aria-label={t('pooling.joinPool.dialogLabel')} style={{ width: '100%', maxWidth: 560, background: '#FFFDF8', borderRadius: 20, padding: 20, maxHeight: '85vh', overflowY: 'auto', display: 'grid', gap: 14, boxShadow: '0 20px 50px rgba(0,0,0,0.25)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: 18, color: '#153C2B' }}>{t('pooling.joinPool.title')} · {t('pooling.joinPool.step')} {step} {t('pooling.joinPool.of6')}</strong>
          <button type="button" onClick={onClose} aria-label={t('pooling.joinPool.closeLabel')} style={{ border: 0, background: 'transparent', cursor: 'pointer' }}><X size={20} /></button>
        </div>

        {error && <div role="alert" style={{ padding: 10, borderRadius: 10, background: '#FDECEC', color: '#A33D35', fontSize: 13 }}>{error}</div>}

        {step === 1 && (
          <div style={{ display: 'grid', gap: 10 }}>
            <div style={{ fontSize: 14, color: '#59685F' }}>{t('pooling.joinPool.selectListing')} ({commodity}):</div>
            {loading ? <p>{t('pooling.joinPool.loadingListings')}</p> : listings.length === 0 ? (
              <div style={{ padding: 12, background: '#F0EEE5', borderRadius: 10, fontSize: 14 }}>
                {t('pooling.joinPool.noActiveListing')} ({commodity}). {t('pooling.joinPool.createOrActivate')}
                <a href={`/farmer/listings?returnTo=pool&poolId=${encodeURIComponent(poolId)}`} style={{ display: 'inline-block', marginTop: 8, color: '#246B48', fontWeight: 700 }}>{t('pooling.joinPool.createListingLink')} ({commodity})</a>
              </div>
            ) : listings.map((l) => {
              const lid = l.listing_id || l.id || '';
              const rem = Number(l.remaining_quantity_kg ?? l.available_quantity_kg ?? l.quantity_kg ?? 0);
              return (
                <label key={lid} style={{ display: 'flex', gap: 10, padding: 12, borderRadius: 12, border: `1.5px solid ${selectedListingId === lid ? '#246B48' : '#DCE3D9'}`, cursor: 'pointer' }}>
                  <input type="radio" name="join-listing" checked={selectedListingId === lid} onChange={() => { setSelectedListingId(lid); setPickupLabel(l.pickup_location || ''); }} />
                  <div><strong>{l.commodity || l.crop_name}</strong> · {rem.toLocaleString()} {t('pooling.joinPool.kgAvailable')}</div>
                </label>
              );
            })}
            <button type="button" className="bf-mobile-btn-primary" disabled={!selectedListingId} onClick={() => setStep(2)}>{t('pooling.joinPool.next')}</button>
          </div>
        )}

        {step === 2 && (
          <div style={{ display: 'grid', gap: 10 }}>
            <label style={{ fontWeight: 700, fontSize: 14 }}>
              {t('pooling.joinPool.quantityLabel')} — {t('pooling.joinPool.max')} {maxAllowedKg.toLocaleString()} kg
              <input type="number" min={1} max={maxAllowedKg} value={quantityKg} onChange={(e) => setQuantityKg(e.target.value)} style={{ display: 'block', width: '100%', height: 46, marginTop: 6, padding: '0 12px', borderRadius: 10, border: '1px solid #DCE3D9' }} />
            </label>
            <div style={{ fontSize: 13, color: '#59685F' }}>
              {t('pooling.joinPool.estCost')} <strong>₹{estTotalInr.toLocaleString()}</strong>. {t('pooling.joinPool.noPaymentDemo')}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="bf-mobile-btn-secondary" onClick={() => setStep(1)}>{t('pooling.joinPool.back')}</button>
              <button type="button" className="bf-mobile-btn-primary" disabled={qtyNum <= 0 || qtyNum > maxAllowedKg} onClick={() => setStep(3)}>{t('pooling.joinPool.next')}</button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div style={{ display: 'grid', gap: 10 }}>
            <label style={{ fontWeight: 700, fontSize: 14 }}>
              {t('pooling.joinPool.pickupPoint')}
              <input value={pickupLabel} onChange={(e) => setPickupLabel(e.target.value)} placeholder={t('pooling.joinPool.pickupPlaceholder')} style={{ display: 'block', width: '100%', height: 46, marginTop: 6, padding: '0 12px', borderRadius: 10, border: '1px solid #DCE3D9' }} />
            </label>
            <label style={{ fontWeight: 700, fontSize: 14 }}>
              {t('pooling.joinPool.optionalNote')}
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('pooling.joinPool.notePlaceholder')} style={{ display: 'block', width: '100%', height: 46, marginTop: 6, padding: '0 12px', borderRadius: 10, border: '1px solid #DCE3D9' }} />
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="bf-mobile-btn-secondary" onClick={() => setStep(2)}>{t('pooling.joinPool.back')}</button>
              <button type="button" className="bf-mobile-btn-primary" disabled={!pickupLabel.trim()} onClick={() => setStep(4)}>{t('pooling.joinPool.review')}</button>
            </div>
          </div>
        )}

        {step === 4 && (
          <div style={{ display: 'grid', gap: 10 }}>
            <div style={{ fontSize: 14 }}>
              <div>{t('pooling.joinPool.quantitySummary')} <strong>{qtyNum} kg</strong></div>
              <div>{t('pooling.joinPool.estCost')} <strong>₹{estTotalInr.toLocaleString()}</strong></div>
              <div>{t('pooling.joinPool.pickupSummary')} <strong>{pickupLabel}</strong></div>
            </div>
            <label style={{ display: 'flex', gap: 8, fontSize: 13, alignItems: 'center' }}>
              <input type="checkbox" checked={acceptedTerms} onChange={(e) => setAcceptedTerms(e.target.checked)} />
              <span>{t('pooling.joinPool.agreeTerms')}</span>
            </label>
            {!acceptedTerms && <div style={{ fontSize: 12, color: '#A33D35' }}>{t('pooling.joinPool.acceptTermsWarning')}</div>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="bf-mobile-btn-secondary" onClick={() => setStep(3)}>{t('pooling.joinPool.back')}</button>
              <button type="button" className="bf-mobile-btn-primary" disabled={!acceptedTerms} onClick={() => setStep(5)}>
                {t('pooling.joinPool.continueToJoin')}
              </button>
            </div>
          </div>
        )}

        {step === 5 && (
          <div style={{ display: 'grid', gap: 12, textAlign: 'center' }}>
            <strong>{t('pooling.joinPool.confirmTitle')}</strong>
            <div style={{ fontSize: 14, color: '#59685F' }}>{t('pooling.joinPool.noPaymentNeeded')}</div>
            <div style={{ fontSize: 16, color: '#153C2B' }}>{t('pooling.joinPool.yourQuantity')} <strong>{qtyNum.toLocaleString()} kg</strong></div>
            <button type="button" className="bf-mobile-btn-primary" disabled={submitting} onClick={() => void handleDemoJoin()}>
              {submitting ? t('pooling.joinPool.joining') : t('pooling.joinPool.joinPoolBtn')}
            </button>
            <button type="button" className="bf-mobile-btn-secondary" disabled={submitting} onClick={() => setStep(4)}>{t('pooling.joinPool.back')}</button>
          </div>
        )}

        {step === 6 && (
          <div style={{ display: 'grid', gap: 12, textAlign: 'center' }}>
            <CheckCircle2 size={40} color="#246B48" style={{ margin: '0 auto' }} />
            <strong>{t('pooling.joinPool.joinedTitle')}</strong>
            {booking?.booking_id && <div style={{ fontSize: 13, color: '#59685F' }}>{t('pooling.joinPool.bookingId')} {booking.booking_id}</div>}
            <button type="button" className="bf-mobile-btn-primary" onClick={onClose}>{t('pooling.joinPool.done')}</button>
          </div>
        )}
      </div>
    </div>
  );
};
