import { describe, expect, it } from 'vitest';
import { BitstampSource, parseBitstampOhlc, parseBitstampPairs } from '../src/data/bitstamp';

describe('Bitstamp', () => {
  it('lists pairs as TradingView writes them', () => {
    const list = parseBitstampPairs([
      { name: 'ETH/USD', url_symbol: 'ethusd', base_decimals: 8, counter_decimals: 1, trading: 'Enabled', description: 'Ether / U.S. dollar' },
      { name: 'OLD/USD', url_symbol: 'oldusd', trading: 'Disabled' },
    ]);
    expect(list).toEqual([{ symbol: 'ETHUSD', base: 'ETH', quote: 'USD', pricePrecision: 1, volumePrecision: 8, name: 'Ether / U.S. dollar' }]);
  });

  it('reads OHLC rows in time order', () => {
    const bars = parseBitstampOhlc({ data: { ohlc: [
      { timestamp: '120', open: '2', high: '3', low: '1', close: '2.5', volume: '10' },
      { timestamp: '60', open: '1', high: '2', low: '0.5', close: '2', volume: '5' },
    ] } });
    expect(bars.map((b) => b.time)).toEqual([60_000, 120_000]);
  });

  it('asks for the right step and window', async () => {
    const urls: string[] = [];
    const src = new BitstampSource({
      fetch: async (url) => {
        urls.push(String(url));
        return new Response(JSON.stringify({ data: { ohlc: [] } }));
      },
    });
    await src.fetchCandles('ETHUSD', '4h', { limit: 100, before: 1_700_006_400_000 });
    expect(urls[0]).toContain('/ohlc/ethusd/?step=14400&limit=100&end=1700006399');
  });
});
