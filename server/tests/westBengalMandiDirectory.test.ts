import { describe, expect, it } from 'vitest';
import { WEST_BENGAL_MANDI_DIRECTORY } from '../src/data/westBengalAgriMarkets.js';

describe('West Bengal public mandi directory', () => {
  it('contains only source-listed West Bengal APMC mandis with valid coordinates', () => {
    const { markets } = WEST_BENGAL_MANDI_DIRECTORY;
    expect(markets).toHaveLength(78);
    expect(new Set(markets.map((market) => market.market_id)).size).toBe(markets.length);

    for (const market of markets) {
      expect(market.state).toBe('West Bengal');
      expect(market.market_type).toBe('Mandi (APMC)');
      expect(Number.isFinite(market.latitude)).toBe(true);
      expect(Number.isFinite(market.longitude)).toBe(true);
      expect(market.latitude).toBeGreaterThanOrEqual(-90);
      expect(market.latitude).toBeLessThanOrEqual(90);
      expect(market.longitude).toBeGreaterThanOrEqual(-180);
      expect(market.longitude).toBeLessThanOrEqual(180);
    }
  });

  it('records the dataset provenance and coordinate limitation', () => {
    expect(WEST_BENGAL_MANDI_DIRECTORY.dataset).toBe('therajasekhar/india-public-agri-markets');
    expect(WEST_BENGAL_MANDI_DIRECTORY.coordinate_note).toMatch(/approximate/i);
  });
});
