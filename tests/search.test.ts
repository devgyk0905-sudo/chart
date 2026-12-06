import { describe, expect, it } from 'vitest';
import { searchSymbols } from '../src/data/search';

describe('search words', () => {
  const list = [
    { symbol: 'XAG/USD', base: 'XAG', quote: 'USD', pricePrecision: 2, volumePrecision: 0, name: 'Silver Spot' },
    { symbol: 'SLV', base: 'SLV', quote: 'USD', pricePrecision: 2, volumePrecision: 0, name: 'iShares Silver Trust', market: 'etf' as const },
    { symbol: 'SIL', base: 'SIL', quote: 'USD', pricePrecision: 2, volumePrecision: 0, name: 'Global X Silver Miners ETF', market: 'etf' as const },
  ];
  it('finds names, with words in any order', () => {
    expect(searchSymbols(list, 'spot silver').map((s) => s.symbol)).toEqual(['XAG/USD']);
    expect(searchSymbols(list, 'silver').map((s) => s.symbol)).toEqual(['SIL', 'SLV', 'XAG/USD']);
    expect(searchSymbols(list, 'silver miners').map((s) => s.symbol)).toEqual(['SIL']);
  });
});
