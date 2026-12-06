import React, { useState } from 'react';
import { Calculator, AlertTriangle, CheckCircle2, Info, Award, TrendingUp } from 'lucide-react';
import { SmartMandiService } from '../smartMandi.service.js';
import { DataTable, ColumnDef } from '../../../../components/ui/DataTable.js';
import { useLanguage } from '../../../../context/LanguageContext';

interface MarketRow {
  market: string;
  district: string;
  priceSource: string;
  arrivalDate?: string;
  expectedPricePerQuintalInr: number;
  saleableQuintals: number;
  grossRevenueInr: number;
  costBreakdown: {
    transportShareInr: number | null;
    loadingInr: number;
    unloadingInr: number;
    mandiFeesInr: number;
    commissionInr: number;
    totalCostInr: number;
  };
  netReturnInr: number;
  netReturnPerHarvestedQuintalInr: number;
  breakEvenPricePerQuintalInr: number;
  completenessStatus: 'COMPLETE' | 'PROVISIONAL';
  missingInputs: string[];
}

export const NetProfitComparisonPanel: React.FC = () => {
  const { t } = useLanguage();
  const [commodity, setCommodity] = useState('Potato');
  const [variety, setVariety] = useState('');
  const [grade, setGrade] = useState('');
  const [quantityValue, setQuantityValue] = useState('10');
  const [quantityUnit, setQuantityUnit] = useState<'quintal' | 'kg'>('quintal');
  const [transportEstimate, setTransportEstimate] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);

  const handleCompare = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const qty = Number(quantityValue);
    if (!commodity.trim() || !Number.isFinite(qty) || qty <= 0) {
      setError(t('smartMandi.invalidCommodityQty'));
      return;
    }

    setLoading(true);
    try {
      const transportNum = Number(transportEstimate);
      const individualQuote =
        Number.isFinite(transportNum) && transportNum > 0
          ? {
              quotedAmountInr: transportNum,
              validUntil: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
              status: 'ACCEPTED' as const,
              isUserEstimate: true,
            }
          : undefined;

      const data = await SmartMandiService.compareNetProfit({
        commodity: commodity.trim(),
        variety: variety.trim() || undefined,
        grade: grade.trim() || undefined,
        quantityValue: qty,
        quantityUnit,
        individualQuote,
      });
      setResult(data);
    } catch (err: any) {
      setError(err?.message || t('smartMandi.netProfitCalcError'));
    } finally {
      setLoading(false);
    }
  };

  const columns: ColumnDef<MarketRow>[] = [
    {
      key: 'market',
      header: t('smartMandi.mandi'),
      render: (r) => (
        <div>
          <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{r.market}</div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{r.district}</div>
        </div>
      ),
    },
    {
      key: 'price',
      header: t('smartMandi.modalPrice'),
      align: 'right',
      render: (r) => (
        <div className="tabular-nums">
          <div style={{ fontWeight: 600 }}>₹{r.expectedPricePerQuintalInr.toFixed(2)}/qtl</div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            {r.priceSource === 'VERIFIED_BUYER_ORDER' ? 'Verified Order' : 'AGMARKNET'}
            {r.arrivalDate ? ` · ${r.arrivalDate}` : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'gross',
      header: t('smartMandi.grossRevenue'),
      align: 'right',
      render: (r) => (
        <span className="tabular-nums">₹{r.grossRevenueInr.toFixed(2)}</span>
      ),
    },
    {
      key: 'transport',
      header: t('smartMandi.transport'),
      align: 'right',
      render: (r) => (
        <span className="tabular-nums" style={{ color: r.costBreakdown.transportShareInr !== null ? 'var(--text-primary)' : '#B45309' }}>
          {r.costBreakdown.transportShareInr !== null
            ? `₹${r.costBreakdown.transportShareInr.toFixed(2)}`
            : t('smartMandi.unavailable')}
        </span>
      ),
    },
    {
      key: 'netReturn',
      header: t('smartMandi.estNetReturn'),
      align: 'right',
      render: (r) => (
        <div className="tabular-nums">
          <div style={{ fontWeight: 700, color: 'var(--emerald-primary)' }}>
            ₹{r.netReturnInr.toFixed(2)}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            ₹{r.netReturnPerHarvestedQuintalInr.toFixed(2)}/qtl · BE ₹{r.breakEvenPricePerQuintalInr.toFixed(0)} · {r.completenessStatus}
          </div>
        </div>
      ),
    },
  ];

  const rec: MarketRow | null = result?.recommendedMarket ?? null;

  return (
    <section
      aria-label={t('smartMandi.netProfitComparison')}
      style={{
        background: 'var(--surface-1)',
        border: '1px solid var(--surface-1-border)',
        borderRadius: '12px',
        padding: '1.25rem',
        marginBottom: '1.25rem',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Calculator size={20} style={{ color: 'var(--emerald-primary)' }} />
          <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-primary)' }}>
            {t('smartMandi.netProfitMandiComparison')}
          </h2>
        </div>
        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>
          {t('smartMandi.rankedByNetRealization')}
        </span>
      </div>

      <form
        onSubmit={handleCompare}
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: '0.75rem',
          marginBottom: '1rem',
        }}
      >
        <div>
          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.25rem' }}>
            {t('smartMandi.commodityRequired')}
          </label>
          <input
            type="text"
            value={commodity}
            onChange={(e) => setCommodity(e.target.value)}
            placeholder={t('smartMandi.commodityPlaceholder')}
            style={{ width: '100%', padding: '0.55rem', borderRadius: '6px', border: '1px solid var(--surface-1-border)', minHeight: '40px' }}
          />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.25rem' }}>
            {t('smartMandi.quantityRequired')}
          </label>
          <div style={{ display: 'flex', gap: '0.35rem' }}>
            <input
              type="number"
              min="0.1"
              step="0.1"
              value={quantityValue}
              onChange={(e) => setQuantityValue(e.target.value)}
              style={{ width: '100%', padding: '0.55rem', borderRadius: '6px', border: '1px solid var(--surface-1-border)', minHeight: '40px' }}
            />
            <select
              value={quantityUnit}
              onChange={(e) => setQuantityUnit(e.target.value as 'quintal' | 'kg')}
              style={{ padding: '0.55rem', borderRadius: '6px', border: '1px solid var(--surface-1-border)', minHeight: '40px' }}
            >
              <option value="quintal">Qtl</option>
              <option value="kg">Kg</option>
            </select>
          </div>
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.25rem' }}>
            {t('smartMandi.varietyOptional')}
          </label>
          <input
            type="text"
            value={variety}
            onChange={(e) => setVariety(e.target.value)}
            placeholder={t('smartMandi.varietyPlaceholder')}
            style={{ width: '100%', padding: '0.55rem', borderRadius: '6px', border: '1px solid var(--surface-1-border)', minHeight: '40px' }}
          />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.25rem' }}>
            {t('smartMandi.gradeOptional')}
          </label>
          <input
            type="text"
            value={grade}
            onChange={(e) => setGrade(e.target.value)}
            placeholder={t('smartMandi.gradePlaceholder')}
            style={{ width: '100%', padding: '0.55rem', borderRadius: '6px', border: '1px solid var(--surface-1-border)', minHeight: '40px' }}
          />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.25rem' }}>
            {t('smartMandi.transportQuoteOptional')}
          </label>
          <input
            type="number"
            min="0"
            value={transportEstimate}
            onChange={(e) => setTransportEstimate(e.target.value)}
            placeholder={t('smartMandi.transportQuotePlaceholder')}
            style={{ width: '100%', padding: '0.55rem', borderRadius: '6px', border: '1px solid var(--surface-1-border)', minHeight: '40px' }}
          />
        </div>
        <div style={{ display: 'flex', alignItems: 'flex-end' }}>
          <button
            type="submit"
            disabled={loading}
            style={{
              width: '100%',
              padding: '0.55rem 1rem',
              borderRadius: '6px',
              border: 'none',
              background: 'var(--emerald-primary)',
              color: '#FFFFFF',
              fontWeight: 700,
              cursor: loading ? 'not-allowed' : 'pointer',
              minHeight: '40px',
            }}
          >
            {loading ? t('smartMandi.calculating') : t('smartMandi.compareNetReturn')}
          </button>
        </div>
      </form>

      {error && (
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.75rem',
            borderRadius: '8px',
            background: '#FEF2F2',
            color: '#991B1B',
            fontSize: '0.85rem',
            marginBottom: '0.75rem',
          }}
        >
          <AlertTriangle size={16} />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}>
          {rec && (
            <div
              style={{
                padding: '1rem',
                borderRadius: '10px',
                background: 'var(--signal-lime-soft)',
                border: '1px solid rgba(22, 132, 71, 0.3)',
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.75rem',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.75rem', fontWeight: 700, color: 'var(--emerald-dark)' }}>
                  <Award size={15} />
                  <span>{t('smartMandi.recommendedMandi')} ({rec.completenessStatus})</span>
                </div>
                <div style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-primary)', marginTop: '0.15rem' }}>
                  {rec.market}, {rec.district}
                </div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
                  Saleable: {rec.saleableQuintals} qtl · Modal: ₹{rec.expectedPricePerQuintalInr.toFixed(2)}/qtl · Break-even: ₹{rec.breakEvenPricePerQuintalInr.toFixed(2)}/qtl
                </div>
              </div>
              <div style={{ textAlign: 'right' }} className="tabular-nums">
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>{t('smartMandi.estimatedNetReturn')}</div>
                <div style={{ fontSize: '1.45rem', fontWeight: 800, color: 'var(--emerald-primary)', display: 'flex', alignItems: 'center', gap: '0.25rem', justifyContent: 'flex-end' }}>
                  <TrendingUp size={18} />
                  <span>₹{rec.netReturnInr.toFixed(2)}</span>
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  ₹{rec.netReturnPerHarvestedQuintalInr.toFixed(2)} / harvested qtl
                </div>
              </div>
            </div>
          )}

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.75rem',
              borderRadius: '8px',
              background: 'var(--surface-3)',
              border: '1px solid var(--surface-3-border)',
              fontSize: '0.85rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Info size={16} style={{ color: 'var(--gov-navy)', flexShrink: 0 }} />
              <span>{result.explanation}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.78rem', fontWeight: 600 }}>
              <CheckCircle2 size={14} style={{ color: result.auditStatus === 'PERSISTED' ? 'var(--emerald-primary)' : '#B45309' }} />
              <span>Audit: {result.auditStatus || 'NOT_PERSISTED'}</span>
            </div>
          </div>

          <DataTable
            data={result.individualResults || []}
            columns={columns}
            keyExtractor={(r) => `${r.market}-${r.district}`}
            emptyMessage={t('smartMandi.noEligibleMarkets')}
          />
        </div>
      )}
    </section>
  );
};
