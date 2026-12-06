import React from 'react';
import { Card } from '../../components/ui/Card.js';
import { Button } from '../../components/ui/Button.js';
import { Link } from 'react-router-dom';
import { FEATURE_IMAGES } from '../../constants/featureImages.js';
import { useLanguage } from '../../context/LanguageContext.js';

export const LoanEligibilityPage: React.FC = () => {
 const { t } = useLanguage();
 return (
 <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', maxWidth: '1280px', margin: '0 auto' }}>
 {/* Header Banner */}
 <div className="page-header-banner">
 <div>
 <span className="badge badge-primary" style={{ marginBottom: '0.35rem' }}>{t('loan.badge')}</span>
 <h1 style={{ fontSize: '1.75rem', fontWeight: 700, color: '#FFFFFF' }}>
 {t('loan.title')}
 </h1>
 <p style={{ color: 'rgba(255,255,255,0.85)', fontSize: '0.9rem', marginTop: '0.2rem' }}>
 {t('loan.subtitle')}
 </p>
 </div>
 </div>

 {/* Main Grid Layout matching Stitch */}
 <div className="grid-dashboard">
 {/* Left Column (Span 8): Credit Assessment Metrics & Score Breakdown */}
 <div className="col-span-8" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
 {/* Assessment Output Card */}
 <Card title={t('loan.resultsTitle')} subtitle={t('loan.resultsSubtitle')}>
 <div className="alert-success" style={{ padding: '1.25rem', marginBottom: '1.5rem' }}>
 <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
 <div>
 <span className="badge badge-primary">{t('loan.highTierBadge')}</span>
 <h2 style={{ fontSize: '1.8rem', fontWeight: 800, margin: '0.35rem 0 0.25rem 0' }}>
 {t('loan.estCreditLimit')}
 </h2>
 <p style={{ fontSize: '0.85rem', opacity: 0.88 }}>
 {t('loan.basedOnAcres')}
 </p>
 </div>
 <Link to="/schemes">
 <Button variant="primary" size="md">{t('loan.applyKccBtn')}</Button>
 </Link>
 </div>
 </div>

 {/* Key Assessment Factors Grid */}
 <h4 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.85rem' }}>{t('loan.keyFactorsTitle')}</h4>
 <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
 <div className="inset-stat">
 <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{t('loan.landOwnershipLabel')}</span>
 <h5 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '0.2rem' }}>{t('loan.landOwnershipValue')}</h5>
 <span style={{ fontSize: '0.7rem', color: 'var(--emerald-primary)', fontWeight: 600 }}>{t('loan.landOwnershipStatus')}</span>
 </div>

 <div className="inset-stat">
 <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{t('loan.ndviHealthLabel')}</span>
 <h5 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '0.2rem' }}>{t('loan.ndviHealthValue')}</h5>
 <span style={{ fontSize: '0.7rem', color: 'var(--emerald-primary)', fontWeight: 600 }}>{t('loan.ndviHealthStatus')}</span>
 </div>

 <div className="inset-stat">
 <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{t('loan.collateralLabel')}</span>
 <h5 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '0.2rem' }}>{t('loan.collateralValue')}</h5>
 <span style={{ fontSize: '0.7rem', color: 'var(--emerald-primary)', fontWeight: 600 }}>{t('loan.collateralStatus')}</span>
 </div>
 </div>
 </Card>

 {/* Recommended Financial Offerings Panel (Stitch reference) */}
 <Card title={t('loan.recommendedTitle')} subtitle={t('loan.recommendedSubtitle')}>
 <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '0.5rem' }}>
 <div className="card-glass" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', padding: '1rem' }}>
 <div>
 <h5 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)' }}>{t('loan.kccProductTitle')}</h5>
 <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
 {t('loan.kccProductDesc')}
 </p>
 </div>
 <Link to="/schemes">
 <Button variant="outline" size="sm">{t('loan.exploreSchemeBtn')}</Button>
 </Link>
 </div>

 <div className="card-glass" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', padding: '1rem' }}>
 <div>
 <h5 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)' }}>{t('loan.solarProductTitle')}</h5>
 <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
 {t('loan.solarProductDesc')}
 </p>
 </div>
 <Link to="/schemes">
 <Button variant="outline" size="sm">{t('loan.viewPartnersBtn')}</Button>
 </Link>
 </div>
 </div>
 </Card>
 </div>

 {/* Right Column (Span 4): Financial Credit Image Hero Card & Document Checklist */}
 <div className="col-span-4" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
 {/* Financial Credit Image Hero Card */}
 <div className="card-feature-backed" style={{ minHeight: '150px' }}>
 <img src={FEATURE_IMAGES.schemes.url} alt="Kisan Credit Card" className="card-feature-bg" />
 <div className="card-feature-overlay" />
 <div className="card-feature-content">
 <span className="badge badge-primary">{t('loan.nabardBadge')}</span>
 <h4 style={{ fontSize: '1.1rem', fontWeight: 800, marginTop: '0.3rem', color: '#FFFFFF' }}>{t('loan.heroTitle')}</h4>
 <p style={{ fontSize: '0.75rem', opacity: 0.88, color: '#FFFFFF' }}>{t('loan.heroSubtitle')}</p>
 </div>
 </div>

 <Card title={t('loan.checklistTitle')} subtitle={t('loan.checklistSubtitle')}>
 <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginTop: '0.5rem' }}>
 <div className="alert-info" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
 <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>check_circle</span>
 <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>{t('loan.docAadhaar')}</span>
 </div>
 <div className="alert-info" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
 <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>check_circle</span>
 <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>{t('loan.docLandRegistry')}</span>
 </div>
 <div className="alert-info" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
 <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>check_circle</span>
 <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>{t('loan.docMandiReceipts')}</span>
 </div>
 </div>
 </Card>
 </div>
 </div>
 </div>
 );
};
