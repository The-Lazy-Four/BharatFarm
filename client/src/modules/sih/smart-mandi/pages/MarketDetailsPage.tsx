import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Truck } from 'lucide-react';
import { MobileBottomNav } from '../../../../components/mobile/MobileBottomNav.js';
import { SmartMandiService, LiveMandiPriceRecord } from '../smartMandi.service.js';
import { useLanguage } from '../../../../context/LanguageContext';

const money = (value: number | null) => value === null ? '—' : `₹${value.toLocaleString('en-IN')}`;

export const MarketDetailsPage: React.FC = () => {
  const { t } = useLanguage();
  const { marketName = '' } = useParams<{ marketName: string }>();
  const navigate = useNavigate();
  const market = marketName;
  const [records, setRecords] = useState<LiveMandiPriceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    SmartMandiService.getLivePrices().then((snapshot) => {
      if (active) setRecords(snapshot.records.filter((record) => record.market.toLocaleLowerCase() === market.toLocaleLowerCase()));
    }).catch((err: any) => { if (active) setError(err?.message || t('smartMandi.officialMarketPricesUnavailable')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [market]);

  const latest = useMemo(() => {
    const sorted = [...records].sort((a, b) => String(b.arrivalDate).localeCompare(String(a.arrivalDate)));
    return sorted.slice(0, 20);
  }, [records]);
  const district = latest[0]?.district;

  return <div className="bf-mobile-shell" style={{ minHeight: '100vh', paddingBottom: 90 }}>
    <header style={{ padding: '18px 16px 20px', background: '#153C2B', color: '#fff' }}>
      <button type="button" onClick={() => navigate(-1)} aria-label={t('smartMandi.backAria')} style={{ display: 'inline-flex', alignItems: 'center', gap: 7, border: 0, padding: 0, background: 'transparent', color: '#fff', fontWeight: 700 }}><ArrowLeft size={18} /> {t('smartMandi.backToPrices')}</button>
      <p style={{ margin: '21px 0 5px', color: '#DCE8D6', fontSize: 12, fontWeight: 800, letterSpacing: '.08em' }}>{t('smartMandi.officialMarketDetails')}</p>
      <h1 style={{ margin: 0, fontSize: 29, lineHeight: 1.1 }}>{market}</h1>
      {district && <p style={{ margin: '8px 0 0', color: '#E4EDD8' }}>{district} · {t('smartMandi.westBengalTitle')}</p>}
    </header>
    <main style={{ padding: 16, display: 'grid', gap: 13 }}>
      <section className="bf-mobile-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div><h2 style={{ margin: 0, fontSize: 18, color: '#153C2B' }}>{t('smartMandi.transportToMandi')}</h2><p style={{ margin: '4px 0 0', color: '#59685F', fontSize: 13 }}>{t('smartMandi.transportToMandiDesc')}</p></div>
        <button type="button" className="bf-mobile-btn-primary" style={{ padding: '0 12px', minHeight: 44 }} onClick={() => navigate(`/farmer-pooling/pools?mandi=${encodeURIComponent(market)}`)}><Truck size={17} /> {t('smartMandi.pools')}</button>
      </section>
      <section className="bf-mobile-card">
        <h2 style={{ margin: '0 0 8px', color: '#153C2B', fontSize: 19 }}>{t('smartMandi.latestReportedPrices')}</h2>
        <p style={{ margin: '0 0 12px', color: '#59685F', fontSize: 13 }}>{t('smartMandi.govReportedData')}</p>
        {loading ? <p>{t('smartMandi.loadingMarketRecords')}</p> : error ? <p role="alert" style={{ color: '#A33D35' }}>{error}</p> : latest.length === 0 ? <p style={{ color: '#59685F' }}>{t('smartMandi.noRecentOfficialPrices')}</p> : <div style={{ display: 'grid', gap: 9 }}>
          {latest.map((record, index) => <article key={`${record.commodity}-${record.variety}-${record.arrivalDate}-${index}`} style={{ padding: '12px 0', borderTop: '1px solid #DCE3D9' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}><div><strong style={{ color: '#1B2A21', fontSize: 16 }}>{record.commodity}</strong>{record.variety && <div style={{ color: '#59685F', fontSize: 13 }}>{record.variety}{record.grade ? ` · ${record.grade}` : ''}</div>}</div><strong style={{ color: '#246B48', fontSize: 19 }}>{money(record.modalPrice)}</strong></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, color: '#59685F', fontSize: 12 }}><span>{t('smartMandi.min')} {money(record.minPrice)} · {t('smartMandi.max')} {money(record.maxPrice)}</span><time>{record.arrivalDate || t('smartMandi.dateUnavailable')}</time></div>
          </article>)}
        </div>}
      </section>
      <p style={{ margin: 0, color: '#59685F', fontSize: 12, lineHeight: 1.45 }}>{t('smartMandi.marketPriceDisclaimer')}</p>
    </main>
    <MobileBottomNav />
  </div>;
};
