import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LiveMandiPriceRecord, SmartMandiService } from '../smartMandi.service.js';
import { SmartMandiFinder, WEST_BENGAL_DISTRICTS } from './SmartMandiFinder.js';
import { useLanguage } from '../../../../context/LanguageContext';
import './LiveMandiPriceDashboard.css';

const PAGE_SIZE = 20;
const LATEST = '__latest__';
const ALL = '';
const normalize = (value: unknown) => String(value ?? '').trim().toLocaleLowerCase('en-IN');
const unique = (records: LiveMandiPriceRecord[], key: keyof LiveMandiPriceRecord) => [...new Set(records.map(r => String(r[key] ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'en-IN'));
const currency = (price: number | null) => price === null ? '—' : `₹${price.toLocaleString('en-IN')}/Quintal`;
const compactCurrency = (price: number | null) => price === null ? '—' : `₹${price.toLocaleString('en-IN')}`;

export const LiveMandiPriceDashboard: React.FC = () => {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const [records, setRecords] = useState<LiveMandiPriceRecord[]>([]);
  const [fetchedAt, setFetchedAt] = useState('');
  const [latestDate, setLatestDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [commodity, setCommodity] = useState(ALL);
  const [district, setDistrict] = useState(ALL);
  const [market, setMarket] = useState(ALL);
  const [date, setDate] = useState(LATEST);
  const [variety, setVariety] = useState(ALL);
  const [grade, setGrade] = useState(ALL);
  const [advanced, setAdvanced] = useState(false);
  const [sort, setSort] = useState('modal-desc');
  const [page, setPage] = useState(1);

  const load = async (force = false) => {
    if (force) setRefreshing(true); else setLoading(true);
    setError(null);
    try { const data = await SmartMandiService.getLivePrices(force); setRecords(data.records); setFetchedAt(data.fetchedAt); setLatestDate(data.latestArrivalDate || ''); setPage(1); }
    catch (err: any) { setError(err?.message || t('smartMandi.unableToRetrievePrices')); }
    finally { setLoading(false); setRefreshing(false); }
  };
  useEffect(() => { void load(); }, []);
  const districts = useMemo(() => Array.from(new Set([...WEST_BENGAL_DISTRICTS, ...records.map(r => r.district).filter(Boolean)])).sort((a, b) => a.localeCompare(b, 'en-IN')), [records]);
  const scopedRecords = useMemo(() => records.filter(r =>
    (!commodity || normalize(r.commodity) === normalize(commodity)) &&
    (!district || normalize(r.district) === normalize(district)) &&
    (!market || normalize(r.market) === normalize(market))
  ), [records, commodity, district, market]);
  const markets = useMemo(() => unique(records.filter(r =>
    (!commodity || normalize(r.commodity) === normalize(commodity)) &&
    (!district || normalize(r.district) === normalize(district))
  ), 'market'), [records, commodity, district]);
  const varieties = useMemo(() => unique(scopedRecords, 'variety'), [scopedRecords]);
  const grades = useMemo(() => unique(scopedRecords.filter(r => !variety || normalize(r.variety) === normalize(variety)), 'grade'), [scopedRecords, variety]);
  const dates = useMemo(() => unique(records, 'arrivalDate'), [records]);
  const filtered = useMemo(() => {
    const selectedDate = date === LATEST ? normalize(latestDate) : normalize(date);
    return records.filter(r => (!commodity || normalize(r.commodity) === normalize(commodity)) && (!district || normalize(r.district) === normalize(district)) && (!market || normalize(r.market) === normalize(market)) && (!selectedDate || normalize(r.arrivalDate) === selectedDate) && (!variety || normalize(r.variety) === normalize(variety)) && (!grade || normalize(r.grade) === normalize(grade))).sort((a, b) => sort === 'modal-asc' ? (a.modalPrice ?? -1) - (b.modalPrice ?? -1) : sort === 'date-desc' ? normalize(b.arrivalDate).localeCompare(normalize(a.arrivalDate)) : (b.modalPrice ?? -1) - (a.modalPrice ?? -1));
  }, [records, commodity, district, market, date, latestDate, variety, grade, sort]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const rows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const priceRecords = records.filter(r => r.modalPrice !== null);
  const highest = [...priceRecords].sort((a, b) => (b.modalPrice || 0) - (a.modalPrice || 0))[0];
  const lowest = [...priceRecords].sort((a, b) => (a.modalPrice || 0) - (b.modalPrice || 0))[0];
  const clear = () => { setCommodity(ALL); setDistrict(ALL); setMarket(ALL); setDate(LATEST); setVariety(ALL); setGrade(ALL); setSort('modal-desc'); setPage(1); };
  const updateCommodity = (value: string) => { setCommodity(value); setMarket(ALL); setVariety(ALL); setGrade(ALL); setPage(1); };
  const updateDistrict = (value: string) => { setDistrict(value); setMarket(ALL); setVariety(ALL); setGrade(ALL); setPage(1); };
  const updateMarket = (value: string) => { setMarket(value); setVariety(ALL); setGrade(ALL); setPage(1); };
  if (loading) return <div style={panel}>{t('smartMandi.loadingOfficialPrices')}</div>;
  if (error) return <div style={panel}><b>{t('smartMandi.pricesUnavailable')}</b><p>{error}</p><button style={primary} onClick={() => void load(true)}>{t('smartMandi.tryAgain')}</button></div>;
  return <section style={{ display: 'grid', gap: 14 }}>
    <div style={{ ...panel, background: 'linear-gradient(120deg, #F0FDF4 0%, #FFFFFF 56%, #ECFDF5 100%)', borderColor: '#BBF7D0' }}><div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}><div><div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 8px', borderRadius: 999, background: '#DCFCE7', color: '#166534', fontSize: 11, fontWeight: 900, letterSpacing: '.04em' }}><span style={{ width: 7, height: 7, borderRadius: '50%', background: '#16A34A' }} />{t('smartMandi.officialDailyData')}</div><h2 style={{ margin: '8px 0 2px', color: '#14532D', fontSize: 26 }}>{t('smartMandi.liveMandiPrices')}</h2><p style={{ margin: '5px 0', color: '#475569' }}>{t('smartMandi.liveMandiSubtitle')}</p><small style={{ color: '#64748B' }}>{t('smartMandi.sourceLabel')}: Government of India — Ministry of Agriculture & Farmers Welfare, <a href="https://www.data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi" target="_blank" rel="noreferrer">data.gov.in</a>.</small></div><button style={{ ...primary, minWidth: 112, alignSelf: 'center' }} disabled={refreshing} onClick={() => void load(true)}>{refreshing ? t('smartMandi.refreshing') : t('smartMandi.refreshBtn')}</button></div><div style={{ display: 'flex', gap: 9, flexWrap: 'wrap', marginTop: 14 }}><span style={metaChip}>{t('smartMandi.latestReport')}: <b>{latestDate || '—'}</b></span><span style={metaChip}>{t('smartMandi.lastFetched')}: <b>{fetchedAt ? new Date(fetchedAt).toLocaleString('en-IN') : '—'}</b></span><span style={metaChip}>{records.length} {t('smartMandi.verifiedRecords')}</span></div></div>
    <div className="bf-mandi-summary" style={grid}>{stat(t('smartMandi.totalPriceRecords'), records.length)}{stat(t('smartMandi.districtsCovered'), districts.length)}{stat(t('smartMandi.marketsCovered'), unique(records, 'market').length)}{stat(t('smartMandi.commoditiesListed'), unique(records, 'commodity').length)}</div>
    <div className="bf-mandi-insights" style={{ ...panel, ...grid, gridTemplateColumns: 'repeat(auto-fit, minmax(205px, 1fr))' }}><Insight title={t('smartMandi.highestModalPrice')} record={highest} color="#15803D"/><Insight title={t('smartMandi.lowestModalPrice')} record={lowest} color="#B45309"/><div style={{ borderLeft: '1px solid #D1FAE5', paddingLeft: 14 }}><small style={{ color:'#64748B', fontWeight:800 }}>{t('smartMandi.marketCoverage')}</small><div style={{ fontWeight:800 }}>{unique(records, 'market').length} {t('smartMandi.reportedMarkets')}</div><div style={{ color:'#475569', fontSize:12 }}>{districts.length} {t('smartMandi.districts')} · {unique(records, 'commodity').length} {t('smartMandi.commodities')}</div></div></div>
    <div className="bf-mandi-smart-finder"><SmartMandiFinder records={records} /></div>
    <div className="bf-mandi-filters" style={{ ...panel, borderColor: '#D1FAE5' }}><div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}><div><b style={{ color: '#14532D' }}>{t('smartMandi.findMarketPrice')}</b><div style={{ color: '#64748B', fontSize: 12, marginTop: 2 }}>{t('smartMandi.chooseOfficialRecords')}</div></div><span style={{ color: '#15803D', fontSize: 12, fontWeight: 800 }}>{filtered.length} {t('smartMandi.recordsMatch')}</span></div><div className="bf-mandi-filter-grid" style={{ ...grid, gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))' }}><Picker label={t('smartMandi.commodity')} all={t('smartMandi.allCommodities')} value={commodity} options={unique(records, 'commodity')} onChange={updateCommodity}/><Picker label={t('smartMandi.district')} all={t('smartMandi.allDistricts')} value={district} options={districts} onChange={updateDistrict}/><Picker label={t('smartMandi.market')} all={t('smartMandi.allMarkets')} value={market} options={markets} onChange={updateMarket}/><label style={label}>{t('smartMandi.reportingDate')}<select style={control} value={date} onChange={e => { setDate(e.target.value); setPage(1); }}><option value={LATEST}>{t('smartMandi.latestAvailable')}</option>{dates.map(v => <option key={v}>{v}</option>)}</select></label><label style={label}>{t('smartMandi.sortBy')}<select style={control} value={sort} onChange={e => { setSort(e.target.value); setPage(1); }}><option value="modal-desc">{t('smartMandi.modalHighToLow')}</option><option value="modal-asc">{t('smartMandi.modalLowToHigh')}</option><option value="date-desc">{t('smartMandi.reportingDate')}</option></select></label></div><div className="bf-mandi-filter-actions" style={{ marginTop: 12, display: 'flex', gap: 10, flexWrap: 'wrap' }}><button style={secondary} onClick={() => setAdvanced(v => !v)}>{advanced ? t('smartMandi.hideAdvancedFilters') : t('smartMandi.advancedFilters')}</button><button style={{ ...secondary, borderColor: '#86EFAC' }} onClick={clear}>{t('smartMandi.clearFilters')}</button></div>{advanced && <div style={{ ...grid, marginTop: 12, paddingTop: 12, borderTop: '1px solid #D1FAE5' }}><Picker label={t('smartMandi.variety')} all={t('smartMandi.allVarieties')} value={variety} options={varieties} onChange={v => { setVariety(v); setGrade(ALL); setPage(1); }}/><Picker label={t('smartMandi.grade')} all={t('smartMandi.allGrades')} value={grade} options={grades} onChange={v => { setGrade(v); setPage(1); }}/></div>}</div>
    <div className="bf-mandi-records" style={{ ...panel, padding: 0, minWidth: 0 }}>
      <div className="bf-mandi-records-header"><div><b style={{ color: '#14532D' }}>{t('smartMandi.marketPriceRecords')}</b><div style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>{filtered.length} {t('smartMandi.matchingRecordsPerQuintal')}</div></div><span className="bf-mandi-records-region">{t('smartMandi.westBengal')}</span></div>
      <div className="bf-mandi-table-scroll"><table style={{ width: '100%', minWidth: 720, borderCollapse: 'collapse' }}><thead><tr>{[t('smartMandi.commodity'),t('smartMandi.market'),t('smartMandi.district'),t('smartMandi.minPrice'),t('smartMandi.maxPrice'),t('smartMandi.modalPrice'),t('smartMandi.reportingDate')].map(h => <th key={h} style={th}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={`${r.district}-${r.market}-${r.commodity}-${r.arrivalDate}-${i}`} onClick={() => navigate(`/sih/market/${encodeURIComponent(r.market)}`)} onKeyDown={(event) => { if (event.key === 'Enter') navigate(`/sih/market/${encodeURIComponent(r.market)}`); }} tabIndex={0} aria-label={`Open ${r.market} market details`} style={{ background: i % 2 ? '#FCFDFD' : '#fff', cursor: 'pointer' }}><td style={{ ...td, fontWeight: 800 }}>{r.commodity}</td><td style={{ ...td, color: '#246B48', fontWeight: 800 }}>{r.market}</td><td style={td}>{r.district}</td><td style={td}>{currency(r.minPrice)}</td><td style={td}>{currency(r.maxPrice)}</td><td style={{ ...td, color: '#15803D', fontWeight: 900 }}>{currency(r.modalPrice)}</td><td style={td}>{r.arrivalDate || '—'}</td></tr>)}</tbody></table></div>
      <div className="bf-mandi-record-cards">{rows.map((r, i) => <button type="button" key={`${r.district}-${r.market}-${r.commodity}-${r.arrivalDate}-${i}`} className="bf-mandi-record-card" onClick={() => navigate(`/sih/market/${encodeURIComponent(r.market)}`)} aria-label={`Open ${r.market} market details`}>
        <span className="bf-mandi-record-title">{r.commodity}</span><span className="bf-mandi-record-market">{r.market}</span><span className="bf-mandi-record-district">{r.district}{r.arrivalDate ? ` · ${r.arrivalDate}` : ''}</span>
        <span className="bf-mandi-record-prices"><span><small>{t('smartMandi.min')}</small><b>{compactCurrency(r.minPrice)}</b></span><span><small>{t('smartMandi.max')}</small><b>{compactCurrency(r.maxPrice)}</b></span><span className="bf-mandi-modal-price"><small>{t('smartMandi.modal')}</small><b>{compactCurrency(r.modalPrice)}</b></span></span>
      </button>)}</div>
      {!rows.length && <p style={{ textAlign: 'center', color: '#64748B', padding: 20 }}>{t('smartMandi.noRecordsMatch')}</p>}
      <div className="bf-mandi-records-pagination"><button style={secondary} disabled={page === 1} onClick={() => setPage(v => v - 1)}>{t('smartMandi.previous')}</button><span style={{ fontSize: 13, fontWeight: 700 }}>{t('smartMandi.pageOf', { page, pageCount })}</span><button style={secondary} disabled={page === pageCount} onClick={() => setPage(v => v + 1)}>{t('smartMandi.next')}</button></div>
    </div>
  </section>;
};

const Picker: React.FC<{label:string; all:string; value:string; options:string[]; onChange:(value:string)=>void}> = ({ label: name, all, value, options, onChange }) => <label style={label}>{name}<select value={value} style={control} onChange={e => onChange(e.target.value)}><option value="">{all}</option>{options.map(v => <option key={v} value={v}>{v}</option>)}</select></label>;
const Insight: React.FC<{title:string; record?:LiveMandiPriceRecord; color:string}> = ({ title, record, color }) => <div><small style={{ color:'#64748B', fontWeight:800 }}>{title.toUpperCase()}</small><div style={{ fontWeight:800 }}>{record ? `${record.commodity} · ${record.market}` : '—'}</div><div style={{ color, fontWeight:900 }}>{record ? currency(record.modalPrice) : '—'}</div></div>;
const stat = (name:string, value:number) => <div style={{ ...panel, padding:12 }}><small style={{ color:'#64748B', fontWeight:700 }}>{name}</small><div style={{ color:'#14532D', fontSize:22, fontWeight:900 }}>{value.toLocaleString('en-IN')}</div></div>;
const panel:React.CSSProperties = { background:'#fff', border:'1px solid #E2E8F0', borderRadius:14, padding:'1rem', boxShadow:'0 2px 8px rgba(15,23,42,.04)' };
const grid:React.CSSProperties = { display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))', gap:10 };
const label:React.CSSProperties = { display:'grid', gap:5, fontSize:12, fontWeight:800, color:'#475569' };
const control:React.CSSProperties = { width:'100%', boxSizing:'border-box', padding:'9px 10px', border:'1px solid #CBD5E1', borderRadius:8, background:'#F8FAFC' };
const primary:React.CSSProperties = { padding:'9px 13px', border:0, borderRadius:8, background:'#15803D', color:'#fff', fontWeight:800, cursor:'pointer' };
const secondary:React.CSSProperties = { padding:'8px 11px', border:'1px solid #BBF7D0', borderRadius:8, background:'#fff', color:'#166534', fontWeight:800, cursor:'pointer' };
const th:React.CSSProperties = { padding:10, textAlign:'left', color:'#475569', borderBottom:'1px solid #E2E8F0', whiteSpace:'nowrap' };
const td:React.CSSProperties = { padding:10, borderBottom:'1px solid #F1F5F9', verticalAlign:'top' };
const metaChip:React.CSSProperties = { padding:'5px 8px', borderRadius:999, background:'#fff', border:'1px solid #D1FAE5', color:'#475569', fontSize:12 };
