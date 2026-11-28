import React, { useState } from 'react';
import { Calculator, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { SmartMandiService } from '../smartMandi.service.js';
import { DataTable, ColumnDef } from '../../../../components/ui/DataTable.js';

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
    totalCostInr: number;
  };
  netReturnInr: number;
  netReturnPerHarvestedQuintalInr: number;
  breakEvenPricePerQuintalInr: number;
  completenessStatus: 'COMPLETE' | 'PROVISIONAL';
  missingInputs: string[];
}

export const NetProfitComparisonPanel: React.FC = () => {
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
      setError('Please enter a valid commodity and positive quantity.');
      return;
    }

    setLoading(true);
    try {
      const transportNum = Number(transportEstimate);
      const individualQuote = Number.isFinite(transportNum) && transportNum > 0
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
      setError(err?.message || 'Unable to calculate net profit comparison.');
    } finally {
      setLoading(false);
    }
  };

  const columns: ColumnDef<MarketRow>[] = [
    {
      key: 'market',
      header: 'Mandi',
      render: (r) => (
        <div>
          <div style={{ fontWeight: 700 }}>{r.market}</div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{r.district}</div>
        </div>
      ),
    },
    {
      key: 'price',
      header: 'Modal Price',
      align: 'right',
      render: (r) => (
        <div>
          <div>₹{r.expectedPricePerQuintalInr.toFixed(2)}/qtl</div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            {r.priceSource === 'VERIFIED_BUYER_ORDER' ? 'Verified Order' : 'AGMARKNET'}
            {r.arrivalDate ? ` · ${r.arrivalDate}` : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'transport',
      header: 'Transport',
      align: 'right',
      render: (r) =>
        r.costBreakdown.transportShareInr !== null
          ? `₹${r.costBreakdown.transportShareInr.toFixed(2)}`
          : 'UNAVAILABLE',
    },
    {
      key: 'netReturn',
      header: 'Est. Net Return',
      align: 'right',
      render: (r) => (
        <div>
          <div style={{ fontWeight: 700, color: 'var(--emerald-primary)' }}>
            ₹{r.netReturnInr.toFixed(2)}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            ₹{r.netReturnPerHarvestedQuintalInr.toFixed(2)}/qtl · {r.completenessStatus}
          </div>
        </div>
      ),
    },
  ];

  return (
    <section
      aria-label="Net Profit Comparison"
      style={{
        background: 'var(--surface-1)',
        border: '1px solid var(--surface-1-border)',
        borderRadius: '10px',
        padding: '1rem',
        marginBottom: '1rem',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
        <Calculator size={18} style={{ color: 'var(--emerald-primary)' }} />
        <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)' }}>
          Net Profit Mandi Comparison
        </h2>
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
            Commodity *
          </label>
          <input
            type="text"
            value={commodity}
            onChange={(e) => setCommodity(e.target.value)}
            placeholder="e.g. Potato"
            style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', border: '1px solid var(--surface-1-border)' }}
          />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.25rem' }}>
            Quantity *
          </label>
          <div style={{ display: 'flex', gap: '0.35rem' }}>
            <input
              type="number"
              min="0.1"
              step="0.1"
              value={quantityValue}
              onChange={(e) => setQuantityValue(e.target.value)}
              style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', border: '1px solid var(--surface-1-border)' }}
            />
            <select
              value={quantityUnit}
              onChange={(e) => setQuantityUnit(e.target.value as 'quintal' | 'kg')}
              style={{ padding: '0.5rem', borderRadius: '6px', border: '1px solid var(--surface-1-border)' }}
            >
              <option value="quintal">Qtl</option>
              <option value="kg">Kg</option>
            </select>
          </div>
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.25rem' }}>
            Variety (optional)
          </label>
          <input
            type="text"
            value={variety}
            onChange={(e) => setVariety(e.target.value)}
            placeholder="e.g. Jyoti"
            style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', border: '1px solid var(--surface-1-border)' }}
          />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.25rem' }}>
            Grade (optional)
          </label>
          <input
            type="text"
            value={grade}
            onChange={(e) => setGrade(e.target.value)}
            placeholder="e.g. FAQ"
            style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', border: '1px solid var(--surface-1-border)' }}
          />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.25rem' }}>
            Transport Quote (₹, optional)
          </label>
          <input
            type="number"
            min="0"
            value={transportEstimate}
            onChange={(e) => setTransportEstimate(e.target.value)}
            placeholder="Leave blank if unavailable"
            style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', border: '1px solid var(--surface-1-border)' }}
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
              minHeight: '38px',
            }}
          >
            {loading ? 'Calculating...' : 'Compare Net Return'}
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
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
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
              <Info size={16} style={{ color: 'var(--gov-navy)' }} />
              <span>{result.explanation}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.78rem', fontWeight: 600 }}>
              <CheckCircle2 size={14} style={{ color: result.auditStatus === 'PERSISTED' ? 'var(--emerald-primary)' : '#B45309' }} />
              <span>Audit: {result.auditStatus || 'NOT_PERSISTED'}</span>
            </div>
          </div>

          {result.auditWarning && (
            <div style={{ fontSize: '0.8rem', color: '#B45309' }}>
              {result.auditWarning}
            </div>
          )}

          <DataTable
            data={result.individualResults || []}
            columns={columns}
            keyExtractor={(r) => `${r.market}-${r.district}`}
            emptyMessage="No eligible markets found with fresh, live pricing for this crop."
          />
        </div>
      )}
    </section>
  );
};
