import React, { useState } from 'react';
import { Card } from '../../components/ui/Card.js';
import { Input } from '../../components/ui/Input.js';
import { FEATURE_IMAGES } from '../../constants/featureImages.js';
import { useLanguage } from '../../context/LanguageContext.js';

export const FarmCalculatorPage: React.FC = () => {
 const { t } = useLanguage();
 const [area, setArea] = useState<number>(2.5);
 const [crop, setCrop] = useState<string>('wheat');

 const fertilizerRequirements = {
 ureaKg: Math.round(area * 45),
 dapKg: Math.round(area * 30),
 mopKg: Math.round(area * 15),
 seedKg: Math.round(area * 40),
 estimatedCost: Math.round(area * 3200),
 expectedYieldQuintal: Math.round(area * 18),
 expectedRevenue: Math.round(area * 18 * 2275)
 };

 return (
 <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', maxWidth: '1280px', margin: '0 auto' }}>
 {/* Header Banner */}
 <div className="page-header-banner">
 <div>
 <span className="badge badge-primary" style={{ marginBottom: '0.35rem' }}>{t('farmCalc.badge')}</span>
 <h1 style={{ fontSize: '1.75rem', fontWeight: 700, color: '#FFFFFF' }}>
 {t('farmCalc.title')}
 </h1>
 <p style={{ color: 'rgba(255,255,255,0.85)', fontSize: '0.9rem', marginTop: '0.2rem' }}>
 {t('farmCalc.subtitle')}
 </p>
 </div>
 </div>

 {/* Main Grid Layout matching Stitch */}
 <div className="grid-dashboard">
 {/* Left Column (Span 8): Field Inputs & Requirement Breakdown */}
 <div className="col-span-8" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
 <Card title={t('farmCalc.paramsTitle')} subtitle={t('farmCalc.paramsSubtitle')}>
 <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1.25rem', marginTop: '0.5rem' }}>
 <Input
 label={t('farmCalc.landSizeLabel')}
 type="number"
 value={area}
 onChange={e => setArea(Number(e.target.value) || 0)}
 step="0.5"
 min="0.1"
 />
 <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
 <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-muted)' }}>{t('farmCalc.targetCropLabel')}</label>
 <select
 value={crop}
 onChange={e => setCrop(e.target.value)}
 className="input-field"
 style={{
 padding: '0.65rem 1rem',
 fontSize: '0.95rem',
 fontWeight: 500,
 outline: 'none'
 }}
 >
 <option value="wheat">{t('farmCalc.cropWheat')}</option>
 <option value="paddy">{t('farmCalc.cropPaddy')}</option>
 <option value="mustard">{t('farmCalc.cropMustard')}</option>
 <option value="maize">{t('farmCalc.cropMaize')}</option>
 <option value="cotton">{t('farmCalc.cropCotton')}</option>
 </select>
 </div>
 </div>
 </Card>

 <Card title={t('farmCalc.dosagesTitle')} subtitle={t('farmCalc.dosagesSubtitle')}>
 <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem', marginTop: '0.5rem' }}>
 <div className="alert-success">
 <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>{t('farmCalc.ureaLabel')}</span>
 <h3 style={{ fontSize: '1.6rem', fontWeight: 800, margin: '0.2rem 0' }}>
 {fertilizerRequirements.ureaKg} <span style={{ fontSize: '0.85rem', fontWeight: 500 }}>{t('farmCalc.kgUnit')}</span>
 </h3>
 <span style={{ fontSize: '0.7rem', opacity: 0.85 }}>{t('farmCalc.ureaNote')}</span>
 </div>

 <div className="alert-warning">
 <span style={{ fontSize: '0.75rem', opacity: 0.85, fontWeight: 600 }}>{t('farmCalc.dapLabel')}</span>
 <h3 style={{ fontSize: '1.6rem', fontWeight: 800, margin: '0.2rem 0' }}>
 {fertilizerRequirements.dapKg} <span style={{ fontSize: '0.85rem', fontWeight: 500 }}>{t('farmCalc.kgUnit')}</span>
 </h3>
 <span style={{ fontSize: '0.7rem', opacity: 0.85 }}>{t('farmCalc.dapNote')}</span>
 </div>

 <div className="alert-info">
 <span style={{ fontSize: '0.75rem', opacity: 0.85, fontWeight: 600 }}>{t('farmCalc.mopLabel')}</span>
 <h3 style={{ fontSize: '1.6rem', fontWeight: 800, margin: '0.2rem 0' }}>
 {fertilizerRequirements.mopKg} <span style={{ fontSize: '0.85rem', fontWeight: 500 }}>{t('farmCalc.kgUnit')}</span>
 </h3>
 <span style={{ fontSize: '0.7rem', opacity: 0.85 }}>{t('farmCalc.mopNote')}</span>
 </div>
 </div>
 </Card>
 </div>

 {/* Right Column (Span 4): Hero Card & Financial Summary */}
 <div className="col-span-4" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
 {/* Farm Calculator Image Hero Card */}
 <div className="card-feature-backed" style={{ minHeight: '140px' }}>
 <img src={FEATURE_IMAGES.calculator.url} alt="Farm Financial Budget" className="card-feature-bg" />
 <div className="card-feature-overlay" />
 <div className="card-feature-content">
 <span className="badge badge-primary">{t('farmCalc.pauBadge')}</span>
 <h4 style={{ fontSize: '1.1rem', fontWeight: 800, marginTop: '0.3rem', color: '#FFFFFF' }}>{t('farmCalc.heroTitle')}</h4>
 <p style={{ fontSize: '0.75rem', opacity: 0.88, color: '#FFFFFF' }}>{t('farmCalc.heroSubtitle')}</p>
 </div>
 </div>

 <Card title={t('farmCalc.returnsTitle')}>
 <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', marginTop: '0.5rem' }}>
 <div className="inset-stat">
 <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>{t('farmCalc.estimatedCostLabel')}</span>
 <h3 style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0.15rem 0' }}>
 ₹{fertilizerRequirements.estimatedCost.toLocaleString()}
 </h3>
 </div>

 <div className="inset-stat">
 <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>{t('farmCalc.projectedYieldLabel')}</span>
 <h3 style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--emerald-primary)', margin: '0.15rem 0' }}>
 {fertilizerRequirements.expectedYieldQuintal} {t('farmCalc.quintalsUnit')}
 </h3>
 </div>

 <div className="inset-stat">
 <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>{t('farmCalc.estimatedRevenueLabel')}</span>
 <h3 style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0.15rem 0' }}>
 ₹{fertilizerRequirements.expectedRevenue.toLocaleString()}
 </h3>
 </div>
 </div>
 </Card>
 </div>
 </div>
 </div>
 );
};
