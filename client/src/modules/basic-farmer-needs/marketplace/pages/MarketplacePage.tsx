import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '@core/ui/Card';
import { useNavigate } from 'react-router-dom';
import { ProductGrid } from '../components/ProductGrid';
import { SearchBar } from '../components/SearchBar';
import { FilterPanel } from '../components/FilterPanel';
import { useMarketplace } from '../hooks/useMarketplace';
import { Spinner } from '@core/ui/Spinner';
import { EmptyState } from '@core/ui/EmptyState';
import { Button } from '@core/ui/Button';
import { FEATURE_IMAGES } from '@core/constants/featureImages';
import { useLanguage } from '../../../../context/LanguageContext';
import { useIsMobile } from '../../../../hooks/useIsMobile';

export const MarketplacePage: React.FC = () => {
 const { listings, isLoading, error } = useMarketplace();
 const [search, setSearch] = useState('');
 const [category, setCategory] = useState('all');
 const { t } = useLanguage();
 const navigate = useNavigate();
 const isMobile = useIsMobile();

 const filtered = listings.filter(item => {
 const q = search.toLowerCase();
 const matchesSearch =
 !q ||
 item.title.toLowerCase().includes(q) ||
 item.sellerName.toLowerCase().includes(q) ||
 item.location.toLowerCase().includes(q);
 const matchesCat = category === 'all' || item.category === category;
 return matchesSearch && matchesCat;
 });

 if (!isMobile) {
 return (
  <div className="bf-marketplace">
   <header className="bf-market-hero">
    <img src={FEATURE_IMAGES.marketplace.url} alt="Fresh produce at a local agricultural market" />
    <div className="bf-market-hero-shade" />
    <div className="bf-market-hero-copy">
     <span className="bf-market-kicker">{t('marketplace.directTradeEcosystem')}</span>
     <h1>{t('basicNeeds.marketplaceTitle')}</h1>
     <p>Discover produce and farm inputs listed by sellers. Review each listing’s price, quantity and location before you connect.</p>
     <div className="bf-market-actions"><Link className="bf-market-cta" to="/marketplace/new">＋ {t('marketplace.listProduce')}</Link><button className="bf-market-text-link" onClick={() => navigate('/sih/smart-mandi')}>Compare with live mandi prices <span>↗</span></button></div>
    </div>
    <span className="bf-market-image-credit">LOCAL TRADE · BHARATFARM</span>
   </header>
   <div className="bf-market-intro"><div><span className="bf-editorial-kicker">THE FARM GATE MARKET</span><h2>Trade with more clarity.</h2></div><p>Listings are provided by sellers. Confirm quality, delivery and final terms directly before purchase.</p></div>
   <section className="bf-market-categories" aria-label="Browse listing categories">
    {(['crops','seeds','fertilizers','equipment'] as const).map((cat, i) => <button key={cat} className={`bf-market-category${category === cat ? ' is-active' : ''}`} onClick={() => setCategory(category === cat ? 'all' : cat)}><span>0{i + 1}</span><strong>{cat}</strong><i>↗</i></button>)}
   </section>
   <section className="bf-market-catalog">
    <div className="bf-market-catalog-head"><div><span className="bf-editorial-kicker">BROWSE THE EXCHANGE</span><h2>Current listings <span>{listings.length.toString().padStart(2, '0')}</span></h2></div><Link to="/marketplace/new">List an item <span>＋</span></Link></div>
    <div className="bf-market-filter"><div className="bf-market-search"><span>⌕</span><SearchBar value={search} onChange={setSearch} /></div><FilterPanel selected={category} onSelect={setCategory} /></div>
    {error && <div className="bf-market-error">Listings could not be reached right now. {error}</div>}
    {isLoading ? <Spinner /> : filtered.length === 0 ? <div className="bf-market-empty"><span className="material-symbols-outlined">storefront</span><div><span className="bf-editorial-kicker">NO SELLER LISTINGS YET</span><h3>{t('marketplace.noListingsFound')}</h3><p>When sellers publish items, you’ll find their current price, quantity and location here.</p></div><Link to="/marketplace/new">Create the first listing <span>↗</span></Link></div> : <ProductGrid products={filtered} />}
   </section>
  </div>
 );
 }

 return (
 <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', maxWidth: '1280px', margin: '0 auto' }}>
 {/* Visual Agricultural Header Banner */}
 <div className="page-header-banner" style={{ padding: '0.85rem 1rem' }}>
 <div>
 <span className="badge badge-primary" style={{ marginBottom: '0.2rem', fontSize: '0.65rem' }}>{t('marketplace.directTradeEcosystem')}</span>
 <h1 style={{ fontSize: '1.35rem', fontWeight: 800, color: '#FFFFFF', margin: 0 }}>
 {t('basicNeeds.marketplaceTitle')}
 </h1>
 <p style={{ color: 'rgba(255,255,255,0.85)', fontSize: '0.8rem', marginTop: '0.15rem' }}>
 {t('moduleHome.topRatedInputs')}
 </p>
 </div>

 <Link to="/marketplace/new">
 <Button variant="primary" size="sm">
 <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>add</span> {t('marketplace.listProduce')}
 </Button>
 </Link>
 </div>

 {/* Featured Market Categories (Image-backed) */}
 <div className="mobile-grid-2">
 <div
 className="card-feature-backed"
 onClick={() => setCategory('crops')}
 style={{ minHeight: '85px', padding: '0.65rem' }}
 >
 <img src={FEATURE_IMAGES.marketplace.url} alt="Crops" className="card-feature-bg" />
 <div className="card-feature-overlay" />
 <div className="card-feature-content">
 <span className="badge badge-primary" style={{ fontSize: '0.6rem', padding: '0.15rem 0.4rem' }}>{t('marketplace.directProduceBadge')}</span>
 <h4 className="text-embossed" style={{ fontSize: '0.9rem', fontWeight: 800, marginTop: '0.15rem' }}>{t('marketplace.freshHarvestCrops')}</h4>
 <p style={{ fontSize: '0.68rem', color: '#FFFFFF', textShadow: '0 1px 3px rgba(0,0,0,0.85)' }}>{t('marketplace.freshHarvestDesc')}</p>
 </div>
 </div>

 <div
 className="card-feature-backed"
 onClick={() => setCategory('seeds')}
 style={{ minHeight: '85px', padding: '0.65rem' }}
 >
 <img src={FEATURE_IMAGES.groupbuying.url} alt="Seeds & Inputs" className="card-feature-bg" />
 <div className="card-feature-overlay" />
 <div className="card-feature-content">
 <span className="badge badge-success" style={{ fontSize: '0.6rem', padding: '0.15rem 0.4rem' }}>{t('marketplace.certifiedInputsBadge')}</span>
 <h4 className="text-embossed" style={{ fontSize: '0.9rem', fontWeight: 800, marginTop: '0.15rem' }}>{t('marketplace.seedsFertilizersTitle')}</h4>
 <p style={{ fontSize: '0.68rem', color: '#FFFFFF', textShadow: '0 1px 3px rgba(0,0,0,0.85)' }}>{t('marketplace.seedsFertilizersDesc')}</p>
 </div>
 </div>

 </div>

 {/* Main Layout Grid */}
 <div className="grid-dashboard" style={{ gap: '0.85rem' }}>
 {/* Main Product Catalog Section (Span 8) */}
 <div className="col-span-8" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
 <Card title={t('marketplace.activeListingsTitle')} subtitle={t('marketplace.activeListingsSub')} style={{ padding: '0.75rem' }}>
 <SearchBar value={search} onChange={setSearch} />
 <FilterPanel selected={category} onSelect={setCategory} />
 {error && <p style={{ color: 'var(--danger)', fontSize: '0.8rem', marginTop: '0.5rem' }}>️ {error}</p>}
 </Card>

 {isLoading ? (
 <Spinner />
 ) : filtered.length === 0 ? (
 <EmptyState message={t('marketplace.noListingsFound')} />
 ) : (
 <ProductGrid products={filtered} />
 )}
 </div>

 {/* Right Sidebar: Live Mandi Benchmark Prices */}
 <div className="col-span-4" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
 <Card title={t('marketplace.benchmarkRatesTitle')} subtitle={t('marketplace.benchmarkRatesSub')} style={{ padding: '0.75rem' }}>
 <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', marginTop: '0.35rem' }}>
 <p style={{ color: 'var(--text-secondary)', fontSize: '0.84rem', lineHeight: 1.6 }}>Check current government market arrivals and modal prices before setting a listing price.</p>
 <Button variant="secondary" onClick={() => navigate('/sih/smart-mandi')}>Open Live Mandi</Button>
 </div>
 </Card>
 </div>
 </div>
 </div>
 );
};

