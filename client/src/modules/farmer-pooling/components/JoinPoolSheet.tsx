import React, { useEffect, useMemo, useState } from 'react';
import { X, CheckCircle2, CreditCard } from 'lucide-react';
import { CropListingDto, FarmerPoolingService } from '../farmerPooling.service.js';
import { ApiClient } from '../../../services/apiClient.js';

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
        if (active) setError(err?.message || 'Could not load your listings.');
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
  const estAdvanceInr = Math.round(estTotalInr * 0.25);

  const handleTestPayment = async () => {
    if (!selectedListing || qtyNum <= 0 || qtyNum > maxAllowedKg || !acceptedTerms) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await ApiClient.post<any>(`/pools/${encodeURIComponent(poolId)}/join-test-payment`, {
        listingId: selectedListing.listing_id || selectedListing.id,
        quantityKg: qtyNum,
        pickupLabel: pickupLabel || selectedListing.pickup_location || 'Farm pickup',
        note,
        idempotencyKey,
        testPaymentConfirmed: true,
      });
      if (!res.success || !res.data) {
        throw new Error(res.error?.message || 'Test payment or pool join failed.');
      }
      setBooking(res.data);
      setStep(6);
      onConfirmed();
    } catch (err: any) {
      setError(err?.message || 'Test payment or pool join failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(13,43,29,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ width: '100%', maxWidth: 560, background: '#FFFDF8', borderRadius: 20, padding: 20, maxHeight: '85vh', overflowY: 'auto', display: 'grid', gap: 14, boxShadow: '0 20px 50px rgba(0,0,0,0.25)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: 18, color: '#153C2B' }}>Join Pool · Step {step} of 6</strong>
          <button type="button" onClick={onClose} aria-label="Close join sheet" style={{ border: 0, background: 'transparent', cursor: 'pointer' }}><X size={20} /></button>
        </div>

        {error && <div role="alert" style={{ padding: 10, borderRadius: 10, background: '#FDECEC', color: '#A33D35', fontSize: 13 }}>{error}</div>}

        {step === 1 && (
          <div style={{ display: 'grid', gap: 10 }}>
            <div style={{ fontSize: 14, color: '#59685F' }}>Select your {commodity} listing:</div>
            {loading ? <p>Loading listings…</p> : listings.length === 0 ? (
              <div style={{ padding: 12, background: '#F0EEE5', borderRadius: 10, fontSize: 14 }}>
                No active {commodity} listing with available quantity was found. Create or activate a matching crop listing, then reopen this pool.
                <a href={`/farmer/listings?returnTo=pool&poolId=${encodeURIComponent(poolId)}`} style={{ display: 'inline-block', marginTop: 8, color: '#246B48', fontWeight: 700 }}>Create a {commodity} listing and return to this pool</a>
              </div>
            ) : listings.map((l) => {
              const lid = l.listing_id || l.id || '';
              const rem = Number(l.remaining_quantity_kg ?? l.available_quantity_kg ?? l.quantity_kg ?? 0);
              return (
                <label key={lid} style={{ display: 'flex', gap: 10, padding: 12, borderRadius: 12, border: `1.5px solid ${selectedListingId === lid ? '#246B48' : '#DCE3D9'}`, cursor: 'pointer' }}>
                  <input type="radio" name="join-listing" checked={selectedListingId === lid} onChange={() => { setSelectedListingId(lid); setPickupLabel(l.pickup_location || ''); }} />
                  <div><strong>{l.commodity || l.crop_name}</strong> · {rem.toLocaleString()} kg available</div>
                </label>
              );
            })}
            <button type="button" className="bf-mobile-btn-primary" disabled={!selectedListingId} onClick={() => setStep(2)}>Next</button>
          </div>
        )}

        {step === 2 && (
          <div style={{ display: 'grid', gap: 10 }}>
            <label style={{ fontWeight: 700, fontSize: 14 }}>
              Quantity (kg) — max {maxAllowedKg.toLocaleString()} kg
              <input type="number" min={1} max={maxAllowedKg} value={quantityKg} onChange={(e) => setQuantityKg(e.target.value)} style={{ display: 'block', width: '100%', height: 46, marginTop: 6, padding: '0 12px', borderRadius: 10, border: '1px solid #DCE3D9' }} />
            </label>
            <div style={{ fontSize: 13, color: '#59685F' }}>
              Estimated total: <strong>₹{estTotalInr.toLocaleString()}</strong> · Estimated 25% advance: <strong>₹{estAdvanceInr.toLocaleString()}</strong> (balance payable later)
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="bf-mobile-btn-secondary" onClick={() => setStep(1)}>Back</button>
              <button type="button" className="bf-mobile-btn-primary" disabled={qtyNum <= 0 || qtyNum > maxAllowedKg} onClick={() => setStep(3)}>Next</button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div style={{ display: 'grid', gap: 10 }}>
            <label style={{ fontWeight: 700, fontSize: 14 }}>
              Pickup Point
              <input value={pickupLabel} onChange={(e) => setPickupLabel(e.target.value)} placeholder="Village / Pickup point" style={{ display: 'block', width: '100%', height: 46, marginTop: 6, padding: '0 12px', borderRadius: 10, border: '1px solid #DCE3D9' }} />
            </label>
            <label style={{ fontWeight: 700, fontSize: 14 }}>
              Optional Note
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Any pickup instructions" style={{ display: 'block', width: '100%', height: 46, marginTop: 6, padding: '0 12px', borderRadius: 10, border: '1px solid #DCE3D9' }} />
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="bf-mobile-btn-secondary" onClick={() => setStep(2)}>Back</button>
              <button type="button" className="bf-mobile-btn-primary" disabled={!pickupLabel.trim()} onClick={() => setStep(4)}>Review</button>
            </div>
          </div>
        )}

        {step === 4 && (
          <div style={{ display: 'grid', gap: 10 }}>
            <div style={{ fontSize: 14 }}>
              <div>Quantity: <strong>{qtyNum} kg</strong></div>
              <div>Estimated Advance (25%): <strong>₹{estAdvanceInr.toLocaleString()}</strong></div>
              <div>Pickup: <strong>{pickupLabel}</strong></div>
            </div>
            <label style={{ display: 'flex', gap: 8, fontSize: 13, alignItems: 'center' }}>
              <input type="checkbox" checked={acceptedTerms} onChange={(e) => setAcceptedTerms(e.target.checked)} />
              <span>I agree to the 12-hour cutoff cancellation rule.</span>
            </label>
            {!acceptedTerms && <div style={{ fontSize: 12, color: '#A33D35' }}>Accept the cancellation rule to continue.</div>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="bf-mobile-btn-secondary" onClick={() => setStep(3)}>Back</button>
              <button type="button" className="bf-mobile-btn-primary" disabled={!acceptedTerms} onClick={() => setStep(5)}>
                Continue to test payment
              </button>
            </div>
          </div>
        )}

        {step === 5 && (
          <div style={{ display: 'grid', gap: 12, textAlign: 'center' }}>
            <CreditCard size={36} color="#246B48" style={{ margin: '0 auto' }} />
            <strong>Simulated payment gateway</strong>
            <div style={{ fontSize: 14, color: '#59685F' }}>Test only. No money will be charged. The pool is joined only after this step succeeds.</div>
            <div style={{ fontSize: 16, color: '#153C2B' }}>Pay advance: <strong>₹{estAdvanceInr.toLocaleString()}</strong></div>
            <button type="button" className="bf-mobile-btn-primary" disabled={submitting} onClick={() => void handleTestPayment()}>
              {submitting ? 'Processing test payment…' : 'Pay & join pool (Test)'}
            </button>
            <button type="button" className="bf-mobile-btn-secondary" disabled={submitting} onClick={() => setStep(4)}>Back</button>
          </div>
        )}

        {step === 6 && (
          <div style={{ display: 'grid', gap: 12, textAlign: 'center' }}>
            <CheckCircle2 size={40} color="#246B48" style={{ margin: '0 auto' }} />
            <strong>Test payment successful · Pool joined</strong>
            {booking?.booking_id && <div style={{ fontSize: 13, color: '#59685F' }}>Booking ID: {booking.booking_id}</div>}
            <button type="button" className="bf-mobile-btn-primary" onClick={onClose}>Done</button>
          </div>
        )}
      </div>
    </div>
  );
};
