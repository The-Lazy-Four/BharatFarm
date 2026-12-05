import { config } from '../config/env.js';
import { getSupabaseAdminClient } from '../config/supabase.js';
import { HISTORICAL_MANDI_RECORDS } from '../data/historicalMandiRecords.js';

const RESOURCE_ID = '9ef84268-d588-465a-a308-a864a43d0070';
const SOURCE_URL = `https://api.data.gov.in/resource/${RESOURCE_ID}`;
const PAGE_SIZE = 100;
const CACHE_TTL_MS = 5 * 60 * 1000;
const STALE_THRESHOLD_MS = 48 * 60 * 60 * 1000;

export type MandiRecordSource = 'LIVE_AGMARKNET' | 'HISTORICAL_ARCHIVE';

export interface MandiPriceRecord {
  state: string;
  district: string;
  market: string;
  commodity: string;
  variety: string;
  grade: string;
  unit?: string;
  arrivalDate: string;
  minPrice: number | null;
  maxPrice: number | null;
  modalPrice: number | null;
  suspicious: boolean;
  recordSource?: MandiRecordSource;
  isHistorical?: boolean;
  isStale?: boolean;
  rawRecord?: Record<string, unknown>;
}

export interface MandiPriceSnapshot {
  records: MandiPriceRecord[];
  fetchedAt: string;
  latestArrivalDate: string | null;
  source: 'Government of India — data.gov.in / AGMARKNET';
  apiStatus: 'LIVE' | 'FALLBACK_HISTORICAL';
  fallbackReason?: string;
  totalSourceRecords: number;
  liveRecordCount: number;
  historicalRecordCount: number;
  staleRecordCount: number;
  isStale: boolean;
}

type DataGovRecord = Record<string, unknown>;
type DataGovResponse = { records?: DataGovRecord[]; total?: number | string };

export class MandiPriceService {
  private static cache: { expiresAt: number; snapshot: MandiPriceSnapshot } | null = null;

  static clearCache(): void {
    this.cache = null;
  }

  static async getWestBengalPrices(forceRefresh = false, nowMs = Date.now()): Promise<MandiPriceSnapshot> {
    if (!config.dataGovInApiKey) {
      throw new Error('DATA_GOV_IN_API_KEY is not configured');
    }
    if (!forceRefresh && this.cache && this.cache.expiresAt > nowMs) {
      return this.cache.snapshot;
    }

    const rawRecords: DataGovRecord[] = [];
    let total = Infinity;
    const unique = new Map<string, MandiPriceRecord>();

    // Pre-populate with official historical archive, explicitly marked as historical
    for (const record of HISTORICAL_MANDI_RECORDS) {
      const key = [record.district, record.market, record.commodity, record.variety, record.grade, record.arrivalDate].join('|').toLowerCase();
      unique.set(key, {
        ...record,
        unit: 'INR/Quintal',
        recordSource: 'HISTORICAL_ARCHIVE',
        isHistorical: true,
        isStale: this.isRecordStale(record.arrivalDate, nowMs)
      });
    }

    let apiStatus: 'LIVE' | 'FALLBACK_HISTORICAL' = 'LIVE';
    let fallbackReason: string | undefined;

    try {
      for (let offset = 0; offset < total; offset += PAGE_SIZE) {
        const query = new URLSearchParams({
          'api-key': config.dataGovInApiKey,
          format: 'json',
          offset: String(offset),
          limit: String(PAGE_SIZE),
          'filters[state.keyword]': 'West Bengal'
        });
        const response = await fetch(`${SOURCE_URL}?${query.toString()}`, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(15_000)
        });
        if (!response.ok) {
          throw new Error(`Government mandi data service returned HTTP ${response.status}`);
        }
        const page = await response.json() as DataGovResponse;
        const records = Array.isArray(page.records) ? page.records : [];
        total = Number.isFinite(Number(page.total)) ? Number(page.total) : records.length;
        rawRecords.push(...records);
        if (records.length < PAGE_SIZE || rawRecords.length >= total) break;
      }

      for (const record of rawRecords) {
        const normalized = this.normalize(record, nowMs);
        if (!normalized) continue;
        const key = [normalized.district, normalized.market, normalized.commodity, normalized.variety, normalized.grade, normalized.arrivalDate].join('|').toLowerCase();
        unique.set(key, normalized);
      }
    } catch (err: any) {
      if (unique.size === 0) {
        throw err;
      }
      apiStatus = 'FALLBACK_HISTORICAL';
      fallbackReason = err?.message || 'AGMARKNET API unavailable; serving historical archive';
    }

    const records = [...unique.values()];
    const latestArrivalDate = records
      .map(record => record.arrivalDate)
      .filter(Boolean)
      .sort((a, b) => this.arrivalTimestamp(b) - this.arrivalTimestamp(a))[0] || null;

    const liveRecordCount = records.filter(r => !r.isHistorical).length;
    const historicalRecordCount = records.filter(r => r.isHistorical).length;
    const staleRecordCount = records.filter(r => r.isStale).length;

    const snapshot: MandiPriceSnapshot = {
      records,
      fetchedAt: new Date(nowMs).toISOString(),
      latestArrivalDate,
      source: 'Government of India — data.gov.in / AGMARKNET',
      apiStatus,
      ...(fallbackReason ? { fallbackReason } : {}),
      totalSourceRecords: rawRecords.length,
      liveRecordCount,
      historicalRecordCount,
      staleRecordCount,
      isStale: !latestArrivalDate || this.isRecordStale(latestArrivalDate, nowMs)
    };
    this.cache = { snapshot, expiresAt: nowMs + CACHE_TTL_MS };
    return snapshot;
  }

  static normalizeUnit(rawUnit: unknown): string {
    const unit = String(rawUnit ?? '').trim().toLowerCase();
    if (!unit || unit.includes('quintal') || unit === 'qtl') return 'INR/Quintal';
    if (unit.includes('kg') || unit.includes('kilogram')) return 'INR/Kg';
    if (unit.includes('ton') || unit.includes('mt')) return 'INR/MT';
    return String(rawUnit).trim();
  }

  static isRecordStale(arrivalDate: string, nowMs = Date.now()): boolean {
    const ts = this.arrivalTimestamp(arrivalDate);
    if (ts <= 0) return true;
    return (nowMs - ts) > STALE_THRESHOLD_MS;
  }

  private static normalize(record: DataGovRecord, nowMs: number): MandiPriceRecord | null {
    const text = (name: string) => String(record[name] ?? '').trim();
    const number = (name: string): number | null => {
      const raw = String(record[name] ?? '').replace(/,/g, '').trim();
      if (!raw) return null;
      const value = Number(raw);
      return Number.isFinite(value) && value >= 0 ? value : null;
    };
    const district = text('district');
    const market = text('market');
    const commodity = text('commodity');
    if (!district || !market || !commodity) return null;
    const arrivalDate = text('arrival_date');
    const minPrice = number('min_price');
    const maxPrice = number('max_price');
    const modalPrice = number('modal_price');
    return {
      state: text('state') || 'West Bengal',
      district,
      market,
      commodity,
      variety: text('variety') || '—',
      grade: text('grade') || '—',
      unit: this.normalizeUnit(record['unit'] ?? record['price_unit']),
      arrivalDate,
      minPrice,
      maxPrice,
      modalPrice,
      suspicious: (minPrice !== null && maxPrice !== null && minPrice > maxPrice) ||
        (modalPrice !== null && minPrice !== null && maxPrice !== null && (modalPrice < minPrice || modalPrice > maxPrice)),
      recordSource: 'LIVE_AGMARKNET',
      isHistorical: false,
      isStale: this.isRecordStale(arrivalDate, nowMs),
      rawRecord: record
    };
  }

  private static arrivalTimestamp(value: string): number {
    const [day, month, year] = value.split('/').map(Number);
    return Number.isFinite(day) && Number.isFinite(month) && Number.isFinite(year)
      ? Date.UTC(year, month - 1, day)
      : 0;
  }

  private static toIsoDate(value: string): string | null {
    const [day, month, year] = value.split('/').map(Number);
    if (!Number.isFinite(day) || !Number.isFinite(month) || !Number.isFinite(year)) return null;
    const mm = String(month).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    return `${year}-${mm}-${dd}`;
  }

  static async persistSnapshots(
    records: MandiPriceRecord[],
    fetchedAt: string
  ): Promise<{ persistedCount: number; failedBatches: number; status: 'PERSISTED' | 'PARTIAL_FAILURE' | 'UNAVAILABLE' }> {
    const supabase = getSupabaseAdminClient();
    if (!supabase) {
      return { persistedCount: 0, failedBatches: 0, status: 'UNAVAILABLE' };
    }

    const rows = records
      .filter(r => !r.isHistorical && r.recordSource === 'LIVE_AGMARKNET')
      .map(r => ({
        state: r.state,
        district: r.district,
        market: r.market,
        commodity: r.commodity,
        variety: r.variety || '—',
        grade: r.grade || '—',
        unit: r.unit || 'INR/Quintal',
        arrival_date: this.toIsoDate(r.arrivalDate),
        min_price: r.minPrice,
        max_price: r.maxPrice,
        modal_price: r.modalPrice,
        source: 'data.gov.in/9ef84268-d588-465a-a308-a864a43d0070',
        is_historical: false,
        is_stale: Boolean(r.isStale),
        suspicious: Boolean(r.suspicious),
        fetched_at: fetchedAt,
        raw_record: r.rawRecord ?? null,
      }));

    if (rows.length === 0) {
      return { persistedCount: 0, failedBatches: 0, status: 'PERSISTED' };
    }

    let persistedCount = 0;
    let failedBatches = 0;
    const BATCH_SIZE = 100;

    for (let i = 0; i < rows.length; i += BATCH_SIZE) {
      const batch = rows.slice(i, i + BATCH_SIZE);
      const { error } = await supabase
        .from('mandi_price_snapshots')
        .upsert(batch, {
          onConflict: 'state,district,market,commodity,variety,grade,arrival_date,source',
        });
      if (error) {
        failedBatches += 1;
      } else {
        persistedCount += batch.length;
      }
    }

    return {
      persistedCount,
      failedBatches,
      status: failedBatches > 0 ? 'PARTIAL_FAILURE' : 'PERSISTED',
    };
  }

  private static isSyncRunning = false;

  static async runScheduledSync(): Promise<{
    status: 'SKIPPED_LOCKED' | 'SUCCESS' | 'PARTIAL_FAILURE' | 'FAILED';
    startedAt: string;
    completedAt: string;
    fetchedCount: number;
    persistedCount: number;
    failedBatches: number;
    error?: string;
  }> {
    const startedAt = new Date().toISOString();
    if (this.isSyncRunning) {
      return {
        status: 'SKIPPED_LOCKED',
        startedAt,
        completedAt: new Date().toISOString(),
        fetchedCount: 0,
        persistedCount: 0,
        failedBatches: 0,
      };
    }

    this.isSyncRunning = true;
    try {
      const snapshot = await this.getWestBengalPrices(true);
      if (snapshot.apiStatus !== 'LIVE' || snapshot.liveRecordCount === 0) {
        throw new Error(
          snapshot.fallbackReason || 'AGMARKNET returned no live West Bengal records; historical archive was not persisted as new daily data'
        );
      }
      const persist = await this.persistSnapshots(snapshot.records, snapshot.fetchedAt);
      const completedAt = new Date().toISOString();
      const status =
        persist.status === 'PERSISTED'
          ? 'SUCCESS'
          : persist.status === 'PARTIAL_FAILURE'
            ? 'PARTIAL_FAILURE'
            : 'FAILED';
      return {
        status,
        startedAt,
        completedAt,
        fetchedCount: snapshot.records.length,
        persistedCount: persist.persistedCount,
        failedBatches: persist.failedBatches,
      };
    } catch (err: any) {
      return {
        status: 'FAILED',
        startedAt,
        completedAt: new Date().toISOString(),
        fetchedCount: 0,
        persistedCount: 0,
        failedBatches: 0,
        error: err?.message || 'Scheduled sync failed',
      };
    } finally {
      this.isSyncRunning = false;
    }
  }
}
