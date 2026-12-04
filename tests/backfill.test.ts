import { beforeEach, describe, expect, it } from 'vitest';
import { setBackfill, withBackfill } from '../src/data/backfill';
import type { Candle, DataSource } from '../src/data/types';

const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
  key: () => null,
  length: 0,
} as Storage;

const bar = (time: number): Candle => ({ time, open: 1, high: 1, low: 1, close: 1, volume: 0 });

function fakeSource(id: string, fetch: DataSource['fetchCandles']): DataSource {
  return { id, name: id, timeframes: ['1D'], fetchCandles: fetch, subscribe: () => () => undefined } as unknown as DataSource;
}

describe('CSV history in front of a live source', () => {
  beforeEach(() => localStorage.clear());

  it('serves the dataset once the live source has nothing older', async () => {
    const live = fakeSource('bybit', async (_s, _tf, o) => (o?.before === undefined ? [bar(100), bar(200)] : o.before > 100 ? [bar(100)] : []));
    const csv = fakeSource('csv', async (_s, _tf, o) => [bar(10), bar(50), bar(150)].filter((b) => o?.before === undefined || b.time < o.before));
    const src = withBackfill(live, () => csv);
    expect((await src.fetchCandles('XAGUSDT.P', '1D', { before: 100 })).length).toBe(0);
    setBackfill('bybit', 'XAGUSDT.P', 'SILVER');
    expect((await src.fetchCandles('XAGUSDT.P', '1D', {})).map((b) => b.time)).toEqual([100, 200]);
    expect((await src.fetchCandles('XAGUSDT.P', '1D', { before: 100 })).map((b) => b.time)).toEqual([10, 50]);
  });

  it('falls back to the dataset when the provider refuses old dates', async () => {
    const live = fakeSource('twelvedata', async () => {
      throw new Error('out of range');
    });
    const csv = fakeSource('csv', async () => [bar(5)]);
    setBackfill('twelvedata', 'XAG/USD', 'SILVER');
    const src = withBackfill(live, () => csv);
    expect((await src.fetchCandles('XAG/USD', '1D', { before: 100 })).map((b) => b.time)).toEqual([5]);
  });
});
