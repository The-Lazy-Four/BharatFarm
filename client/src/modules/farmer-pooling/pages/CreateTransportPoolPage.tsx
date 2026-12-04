import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { MapPin, Truck, CheckCircle2, AlertTriangle, ArrowRight, Package } from 'lucide-react';
import { MobilePageHeader, MobileStatusChip } from '../../../components/mobile/ui/MobilePrimitives.js';
import { MobileBottomNav } from '../../../components/mobile/MobileBottomNav.js';

const STEPS = ['Route', 'Crop & Load', 'Transporter', 'Review'];

export const CreateTransportPoolPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialMandi = searchParams.get('mandi') || '';

  const [step, setStep] = useState(0);
  const [pickup, setPickup] = useState('');
  const [destination, setDestination] = useState(initialMandi);
  const [roadValidated, setRoadValidated] = useState<boolean | null>(null);
  const [crop, setCrop] = useState('Paddy');
  const [quantityKg, setQuantityKg] = useState('1000');
  const [transportDate, setTransportDate] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleValidateRoad = () => {
    if (!pickup.trim()) {
      setRoadValidated(false);
      return;
    }
    setRoadValidated(pickup.trim().length >= 3);
  };

  if (submitted) {
    return (
      <div className="bf-mobile-shell" style={{ paddingBottom: '88px' }}>
        <MobilePageHeader title="Booking Request Sent" backTo="/farmer-pooling/pools" />
        <main style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="bf-mobile-card" style={{ textAlign: 'center', padding: '24px 16px' }}>
            <CheckCircle2 size={40} color="#246B48" style={{ margin: '0 auto 12px' }} />
            <h2 style={{ margin: '0 0 8px', fontSize: '20px', fontWeight: 800, color: 'var(--bf-forest-950)' }}>
              Awaiting Transporter Acceptance
            </h2>
            <p style={{ margin: '0 0 16px', fontSize: '15px', color: 'var(--bf-text-muted)', lineHeight: 1.45 }}>
              Your pool request for {quantityKg} kg {crop} from {pickup} to {destination || 'selected mandi'} has been
              recorded. It will become joinable once a verified transporter accepts.
            </p>
            <MobileStatusChip label="Awaiting Transporter Acceptance" tone="warning" />
            <div style={{ marginTop: '20px' }}>
              <button
                type="button"
                className="bf-mobile-btn-primary"
                style={{ width: '100%' }}
                onClick={() => navigate('/farmer-pooling/pools')}
              >
                Back to Transport Pools
              </button>
            </div>
          </div>
        </main>
        <MobileBottomNav />
      </div>
    );
  }

  return (
    <div className="bf-mobile-shell" style={{ paddingBottom: '88px' }}>
      <MobilePageHeader title="Create Transport Pool" subtitle={`Step ${step + 1} of ${STEPS.length}: ${STEPS[step]}`} backTo="/farmer-pooling/pools" />

      <main style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {/* Stepper */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px' }}>
          {STEPS.map((label, idx) => (
            <div key={label} style={{ textAlign: 'center' }}>
              <div
                style={{
                  height: '6px',
                  borderRadius: '999px',
                  backgroundColor: idx <= step ? 'var(--bf-green-600, #2F8056)' : 'var(--bf-border, #DCE3D9)',
                  marginBottom: '4px',
                }}
              />
              <span style={{ fontSize: '12px', fontWeight: idx === step ? 800 : 600, color: idx <= step ? 'var(--bf-forest-950)' : 'var(--bf-text-muted)' }}>
                {label}
              </span>
            </div>
          ))}
        </div>

        {step === 0 && (
          <div className="bf-mobile-card" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>Select Route &amp; Pickup</h2>
            <div>
              <label style={{ display: 'block', fontSize: '14px', fontWeight: 700, marginBottom: '6px' }}>
                Pickup Location (Main Road Access Required)
              </label>
              <input
                type="text"
                value={pickup}
                onChange={(e) => { setPickup(e.target.value); setRoadValidated(null); }}
                placeholder="e.g. Khatra Main Road, Bankura"
                style={{ width: '100%', height: '48px', padding: '0 14px', borderRadius: '12px', border: '1px solid var(--bf-border)', fontSize: '15px', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '14px', fontWeight: 700, marginBottom: '6px' }}>
                Destination Mandi
              </label>
              <input
                type="text"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="e.g. Bankura Mandi"
                style={{ width: '100%', height: '48px', padding: '0 14px', borderRadius: '12px', border: '1px solid var(--bf-border)', fontSize: '15px', boxSizing: 'border-box' }}
              />
            </div>

            <button type="button" className="bf-mobile-btn-secondary" onClick={handleValidateRoad}>
              <MapPin size={18} />
              <span>Check Main-Road Access</span>
            </button>

            {roadValidated === true && (
              <MobileStatusChip label="Main-road pickup point entered" tone="success" icon={<CheckCircle2 size={14} />} />
            )}
            {roadValidated === false && (
              <MobileStatusChip label="Enter a valid roadside pickup point" tone="error" icon={<AlertTriangle size={14} />} />
            )}

            <button
              type="button"
              className="bf-mobile-btn-primary"
              disabled={!pickup.trim() || !destination.trim()}
              onClick={() => setStep(1)}
            >
              <span>Next: Crop &amp; Load</span>
              <ArrowRight size={18} />
            </button>
          </div>
        )}

        {step === 1 && (
          <div className="bf-mobile-card" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>Crop &amp; Quantity</h2>
            <div>
              <label style={{ display: 'block', fontSize: '14px', fontWeight: 700, marginBottom: '6px' }}>Crop</label>
              <select
                value={crop}
                onChange={(e) => setCrop(e.target.value)}
                style={{ width: '100%', height: '48px', padding: '0 12px', borderRadius: '12px', border: '1px solid var(--bf-border)', fontSize: '15px', backgroundColor: '#FFFFFF' }}
              >
                <option value="Paddy">Paddy</option>
                <option value="Potato">Potato</option>
                <option value="Wheat">Wheat</option>
                <option value="Mustard">Mustard</option>
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '14px', fontWeight: 700, marginBottom: '6px' }}>Quantity (kg)</label>
              <input
                type="number"
                min="50"
                value={quantityKg}
                onChange={(e) => setQuantityKg(e.target.value)}
                style={{ width: '100%', height: '48px', padding: '0 14px', borderRadius: '12px', border: '1px solid var(--bf-border)', fontSize: '15px', boxSizing: 'border-box' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '14px', fontWeight: 700, marginBottom: '6px' }}>Preferred Date</label>
              <input
                type="date"
                value={transportDate}
                onChange={(e) => setTransportDate(e.target.value)}
                style={{ width: '100%', height: '48px', padding: '0 14px', borderRadius: '12px', border: '1px solid var(--bf-border)', fontSize: '15px', boxSizing: 'border-box' }}
              />
            </div>
            <div style={{ display: 'flex', gap: '10px' }}>
              <button type="button" className="bf-mobile-btn-secondary" style={{ flex: 1 }} onClick={() => setStep(0)}>Back</button>
              <button type="button" className="bf-mobile-btn-primary" style={{ flex: 2 }} onClick={() => setStep(2)}>Next: Transporter</button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="bf-mobile-card" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>Choose Transporter</h2>
            <p style={{ margin: 0, fontSize: '14px', color: 'var(--bf-text-muted)', lineHeight: 1.45 }}>
              Verified transporter matching and live quotes are dispatched upon request. No unverified ratings or placeholder quotes are shown.
            </p>
            <div style={{ padding: '14px', borderRadius: '14px', backgroundColor: 'var(--bf-green-100)', display: 'flex', alignItems: 'center', gap: '12px' }}>
              <Truck size={24} color="#246B48" />
              <div>
                <div style={{ fontSize: '15px', fontWeight: 800 }}>Open Dispatch Request</div>
                <div style={{ fontSize: '13px', color: 'var(--bf-text-muted)' }}>Notify verified nearby transporters for {quantityKg} kg {crop}</div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '10px' }}>
              <button type="button" className="bf-mobile-btn-secondary" style={{ flex: 1 }} onClick={() => setStep(1)}>Back</button>
              <button type="button" className="bf-mobile-btn-primary" style={{ flex: 2 }} onClick={() => setStep(3)}>Review Request</button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="bf-mobile-card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>Review &amp; Submit</h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '15px' }}>
              <MapPin size={16} color="#246B48" />
              <span><strong>Route:</strong> {pickup} → {destination}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '15px' }}>
              <Package size={16} color="#246B48" />
              <span><strong>Load:</strong> {quantityKg} kg {crop}</span>
            </div>
            <div style={{ display: 'flex', gap: '10px', marginTop: '8px' }}>
              <button type="button" className="bf-mobile-btn-secondary" style={{ flex: 1 }} onClick={() => setStep(2)}>Back</button>
              <button type="button" className="bf-mobile-btn-primary" style={{ flex: 2 }} onClick={() => setSubmitted(true)}>
                Submit Booking Request
              </button>
            </div>
          </div>
        )}
      </main>
      <MobileBottomNav />
    </div>
  );
};
