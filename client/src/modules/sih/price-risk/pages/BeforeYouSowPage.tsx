import React from 'react';
import { Link } from 'react-router-dom';
import { useIsMobile } from '../../../../hooks/useIsMobile.js';
import { usePriceRisk } from '../hooks/usePriceRisk.js';
import { DesktopPriceRiskPage } from './DesktopPriceRiskPage.js';
import { MobilePriceRiskPage } from './MobilePriceRiskPage.js';
import { MarketCentricMap } from '../components/MarketCentricMap.js';

export const BeforeYouSowPage: React.FC = () => {
  const isMobile = useIsMobile();
  const { farms, farmsLoading, farmsError } = usePriceRisk();
  if (farmsLoading) return <main style={{ minHeight: '60vh', padding: 24, display: 'grid', placeItems: 'center', color: '#355347' }} aria-live="polite">Checking your registered farms…</main>;
  if (farmsError) return <main style={{ minHeight: '60vh', padding: 24, display: 'grid', placeItems: 'center' }}><section style={{ maxWidth: 440, padding: 24, border: '1px solid #D8E4DB', borderRadius: 18, background: '#fff' }}><h1 style={{ marginTop: 0, color: '#173B2B', fontSize: 22 }}>Your farms could not be loaded</h1><p style={{ color: '#52665B', lineHeight: 1.5 }}>{farmsError}</p><button type="button" onClick={() => window.location.reload()} style={{ minHeight: 48, padding: '0 18px', border: 0, borderRadius: 12, background: '#17613B', color: '#fff', fontWeight: 700 }}>Try again</button></section></main>;
  if (farms.length === 0) return <main style={{ minHeight: '75vh', padding: isMobile ? '24px 18px 100px' : 32, display: 'grid', placeItems: 'center', background: '#F6F8F3' }}><section style={{ maxWidth: 520, width: '100%', overflow: 'hidden', borderRadius: 22, border: '1px solid #D9E4D8', background: '#fff', boxShadow: '0 12px 36px rgba(23,59,43,.08)' }}><div style={{ height: 150, background: 'linear-gradient(90deg,rgba(13,52,35,.25),rgba(13,52,35,.05)), url(/assets/images/unsplash/field-mapping-aerial.jpg) center 48%/cover' }} role="img" aria-label="Farm fields seen from above" /><div style={{ padding: isMobile ? 22 : 30 }}><p style={{ margin: '0 0 8px', color: '#36714D', fontSize: 12, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase' }}>Crop Risk</p><h1 style={{ margin: '0 0 10px', color: '#173B2B', fontSize: isMobile ? 24 : 28 }}>Register your farm to continue</h1><p style={{ margin: '0 0 22px', color: '#52665B', lineHeight: 1.55 }}>Crop Risk uses your farm location, area and crops to provide relevant information. Your registered farm details will be used; no sample farm is substituted.</p><div style={{ display: 'grid', gap: 10 }}><Link to="/sih/farmer-registration" style={{ minHeight: 50, display: 'grid', placeItems: 'center', borderRadius: 12, background: '#17613B', color: '#fff', textDecoration: 'none', fontWeight: 750 }}>Register your farm</Link><Link to="/home" style={{ minHeight: 48, display: 'grid', placeItems: 'center', borderRadius: 12, border: '1px solid #D8E4DB', color: '#244A34', textDecoration: 'none', fontWeight: 700 }}>Return to Home</Link></div></div></section></main>;
  const firstFarm = farms[0];
  const page = isMobile ? <MobilePriceRiskPage /> : <DesktopPriceRiskPage />;
  return <><div>{page}</div><main style={{ maxWidth: 1220, margin: '0 auto', padding: isMobile ? '0 16px 100px' : '0 24px 36px' }}><MarketCentricMap fallbackLocation={{ latitude: firstFarm?.latitude ?? undefined, longitude: firstFarm?.longitude ?? undefined }} /></main></>;
};
