import { DERIVED, bucketStart, resampleCandles, type DerivedTimeframeId, type TimeframeId } from './timeframes';
import type { Candle, DataSource, FetchCandlesOptions, SubscribeOptions } from './types';

const isDerived = (tf: TimeframeId): tf is DerivedTimeframeId => tf in DERIVED;

/** Adds the derived sizes whose base size is in `list`, keeping the app's order. */
function withDerivedIds(list: readonly TimeframeId[]): TimeframeId[] {
  const out = new Set(list);
  for (const [id, d] of Object.entries(DERIVED) as Array<[DerivedTimeframeId, (typeof DERIVED)[DerivedTimeframeId]]>) {
    if (list.includes(d.from)) out.add(id);
  }
  return [...out];
}

/**
 * Gives a source the derived bar sizes (3분, 30분, 2시, 3시, 3달, 6달, 12달) by combining its own
 * bars: history from `factor` times as many base bars, live updates from the base stream.
 */
export function withDerived<T extends DataSource>(source: T): T {
  const fetchCandles = source.fetchCandles.bind(source);
  const subscribe = source.subscribe.bind(source);
  const timeframesFor = source.timeframesFor?.bind(source);
  const own = [...source.timeframes];

  const derivedCandles = async (symbol: string, tf: DerivedTimeframeId, options: FetchCandlesOptions = {}): Promise<Candle[]> => {
    const { from, factor } = DERIVED[tf];
    const base = await fetchCandles(symbol, from, { ...options, limit: Math.min((options.limit ?? 100) * factor + factor, 1000) });
    const bars = resampleCandles(base, tf);
    // The oldest bucket may be missing some of its base bars; drop it unless it is all there is.
    return bars.length > 1 && base.length > 0 && bucketStart(tf, base[0].time) !== base[0].time ? bars.slice(1) : bars;
  };

  // Read each time: custom bar sizes can be added while the app runs.
  Object.defineProperty(source, 'timeframes', { get: () => withDerivedIds(own), configurable: true, enumerable: true });
  return Object.assign(source, {
    ...(timeframesFor ? { timeframesFor: (symbol: string) => withDerivedIds(timeframesFor(symbol)) } : {}),
    fetchCandles: (symbol: string, timeframe: TimeframeId, options?: FetchCandlesOptions) =>
      isDerived(timeframe) ? derivedCandles(symbol, timeframe, options) : fetchCandles(symbol, timeframe, options),
    subscribe: (symbol: string, timeframe: TimeframeId, onCandle: (c: Candle) => void, options: SubscribeOptions = {}) => {
      if (!isDerived(timeframe)) return subscribe(symbol, timeframe, onCandle, options);
      const tf = timeframe;
      const { from, factor } = DERIVED[tf];
      // Base bars of the bucket in progress, by start time; the combined bar is sent after each update.
      let bucket = -1;
      const parts = new Map<number, Candle>();
      let stopped = false;
      const take = (c: Candle) => {
        const b = bucketStart(tf, c.time);
        if (b < bucket) return;
        if (b > bucket) {
          bucket = b;
          parts.clear();
        }
        parts.set(c.time, c);
        const merged = resampleCandles([...parts.values()].sort((x, y) => x.time - y.time), tf)[0];
        if (merged) onCandle(merged);
      };
      void fetchCandles(symbol, from, { limit: factor + 1 })
        .then((bars) => {
          if (!stopped) for (const c of bars) take(c);
        })
        .catch(() => undefined);
      const stop = subscribe(symbol, from, take, options);
      return () => {
        stopped = true;
        stop();
      };
    },
  });
}
