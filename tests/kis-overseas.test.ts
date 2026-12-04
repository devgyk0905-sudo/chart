import { describe, expect, it, vi } from 'vitest';
import { KisSource, kisKind } from '../src/data/kis';

describe('한국투자증권 overseas symbols', () => {
  it('tells Korean codes, overseas indexes and US tickers apart', () => {
    expect(kisKind('0001')).toBe('index');
    expect(kisKind('005930')).toBe('stock');
    expect(kisKind('0072R0')).toBe('stock');
    expect(kisKind('COMP')).toBe('overseas');
    expect(kisKind('USDKRW')).toBe('overseas');
    expect(kisKind('SPCX')).toBe('us');
  });

  it('offers the Nasdaq index, the dollar-won rate and typed US tickers in search', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ symbols: [] })));
    const src = new KisSource({ fetch, keys: () => ({ passcode: 'x' }) });
    expect((await src.search('나스닥')).map((s) => s.symbol)).toContain('COMP');
    expect((await src.search('환율')).map((s) => s.symbol)).toEqual(['USDKRW']);
    expect((await src.search('spcx')).map((s) => s.symbol)).toContain('SPCX');
    expect(src.timeframesFor('SPCX')).toEqual(['1D', '1W', '1M', '6M']);
  });

  it('asks the relay for US bars with type=us', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ bars: [{ time: 1, open: 1, high: 1, low: 1, close: 1, volume: 0 }] })));
    const src = new KisSource({ fetch, keys: () => ({ passcode: 'x' }) });
    await src.fetchCandles('QQQ', '1W', { limit: 10 });
    expect(String((fetch.mock.calls[0] as unknown[])[0])).toContain('type=us');
  });
});
