import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MandiPriceService } from '../src/services/mandiPrice.service.js';
import { config } from '../src/config/env.js';

describe('MandiPriceService (Hardened Ingestion)', () => {
  const originalKey = config.dataGovInApiKey;
  const originalFetch = global.fetch;

  beforeEach(() => {
    MandiPriceService.clearCache();
    (config as any).dataGovInApiKey = 'test-api-key';
  });

  afterEach(() => {
    (config as any).dataGovInApiKey = originalKey;
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('normalizes successful live API responses with unit, source, and freshness metadata', async () => {
    const nowMs = Date.UTC(2026, 10, 28, 12, 0, 0); // 2026-11-28
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        total: 1,
        records: [
          {
            state: 'West Bengal',
            district: 'Purba Medinipur',
            market: 'Haldia',
            commodity: 'Potato',
            variety: 'Jyoti',
            grade: 'FAQ',
            arrival_date: '28/11/2026',
            min_price: '1,800',
            max_price: '2,200',
            modal_price: '2,000',
            unit: 'Rs/Quintal'
          }
        ]
      })
    } as any);

    const snapshot = await MandiPriceService.getWestBengalPrices(true, nowMs);

    expect(snapshot.apiStatus).toBe('LIVE');
    expect(snapshot.liveRecordCount).toBe(1);
    expect(snapshot.historicalRecordCount).toBeGreaterThan(0);

    const liveRecord = snapshot.records.find(r => r.market === 'Haldia' && !r.isHistorical);
    expect(liveRecord).toBeDefined();
    expect(liveRecord?.unit).toBe('INR/Quintal');
    expect(liveRecord?.recordSource).toBe('LIVE_AGMARKNET');
    expect(liveRecord?.isStale).toBe(false);
    expect(liveRecord?.modalPrice).toBe(2000);
    expect(liveRecord?.rawRecord).toBeDefined();
  });

  it('skips malformed records missing required fields and flags suspicious prices', async () => {
    const nowMs = Date.UTC(2026, 10, 28, 12, 0, 0);
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        total: 2,
        records: [
          { district: '', market: 'Broken', commodity: 'Potato' }, // missing district
          {
            district: 'Bankura',
            market: 'Bishnupur',
            commodity: 'Tomato',
            arrival_date: '28/11/2026',
            min_price: '3000',
            max_price: '2000', // min > max -> suspicious
            modal_price: '2500'
          }
        ]
      })
    } as any);

    const snapshot = await MandiPriceService.getWestBengalPrices(true, nowMs);
    expect(snapshot.liveRecordCount).toBe(1);
    const rec = snapshot.records.find(r => r.market === 'Bishnupur' && !r.isHistorical);
    expect(rec?.suspicious).toBe(true);
  });

  it('falls back to historical archive on API failure without masking it as live', async () => {
    const nowMs = Date.UTC(2026, 10, 28, 12, 0, 0);
    global.fetch = vi.fn().mockRejectedValue(new Error('ETIMEDOUT'));

    const snapshot = await MandiPriceService.getWestBengalPrices(true, nowMs);

    expect(snapshot.apiStatus).toBe('FALLBACK_HISTORICAL');
    expect(snapshot.fallbackReason).toContain('ETIMEDOUT');
    expect(snapshot.liveRecordCount).toBe(0);
    expect(snapshot.historicalRecordCount).toBeGreaterThan(0);
    expect(snapshot.records.every(r => r.isHistorical && r.recordSource === 'HISTORICAL_ARCHIVE')).toBe(true);
  });

  it('detects stale data and normalizes units', () => {
    const nowMs = Date.UTC(2026, 10, 28, 12, 0, 0);
    expect(MandiPriceService.isRecordStale('28/11/2026', nowMs)).toBe(false);
    expect(MandiPriceService.isRecordStale('20/11/2026', nowMs)).toBe(true);
    expect(MandiPriceService.isRecordStale('invalid-date', nowMs)).toBe(true);

    expect(MandiPriceService.normalizeUnit('Rs/Quintal')).toBe('INR/Quintal');
    expect(MandiPriceService.normalizeUnit('per kg')).toBe('INR/Kg');
    expect(MandiPriceService.normalizeUnit('MT')).toBe('INR/MT');
  });
});
