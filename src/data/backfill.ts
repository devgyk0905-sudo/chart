import type { Candle, DataSource, FetchCandlesOptions } from './types';
import type { TimeframeId } from './timeframes';

/**
 * Older history from an imported CSV dataset, joined in front of a live source's own bars: a
 * Bybit or Twelve Data chart whose data starts in 2026 can show silver back to the 1970s. The
 * live source serves everything it has; once it has nothing older, the dataset's bars before its
 * first bar follow. Links are kept per source and symbol in this browser.
 */
const KEY = 'scandle.backfill';

export function loadBackfills(): Record<string, string> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === 'string'));
  } catch {
    return {};
  }
}

export function backfillFor(source: string, symbol: string): string | undefined {
  return loadBackfills()[`${source}:${symbol}`];
}

export function setBackfill(source: string, symbol: string, dataset: string | null): void {
  const all = loadBackfills();
  if (dataset) all[`${source}:${symbol}`] = dataset;
  else delete all[`${source}:${symbol}`];
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage full or blocked */
  }
}

export function withBackfill<T extends DataSource>(source: T, csv: () => DataSource): T {
  const fetchCandles = source.fetchCandles.bind(source);
  const fromCsv = async (dataset: string, timeframe: TimeframeId, options: FetchCandlesOptions): Promise<Candle[]> => {
    try {
      return await csv().fetchCandles(dataset, timeframe, options);
    } catch {
      return []; // the dataset cannot be shown in this timeframe (daily data on an hourly chart)
    }
  };
  return Object.assign(source, {
    fetchCandles: async (symbol: string, timeframe: TimeframeId, options: FetchCandlesOptions = {}): Promise<Candle[]> => {
      const dataset = backfillFor(source.id, symbol);
      if (!dataset || options.before === undefined) return fetchCandles(symbol, timeframe, options);
      let bars: Candle[];
      try {
        bars = await fetchCandles(symbol, timeframe, options);
      } catch (error) {
        // Some providers refuse dates before their history starts; the dataset covers those.
        const older = await fromCsv(dataset, timeframe, options);
        if (older.length > 0) return older;
        throw error;
      }
      return bars.length > 0 ? bars : fromCsv(dataset, timeframe, options);
    },
  });
}
