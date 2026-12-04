import { startPolling } from './live';
import { resampleCandles } from './timeframes';
import type { Candle, DataSource, FetchCandlesOptions, SubscribeOptions } from './types';

/**
 * No provider serves half-year bars, so 6M is built from monthly bars: history from six times as
 * many months, and live updates by polling the last six months once a minute. Every other
 * timeframe goes straight to the source.
 */
export function withHalfYears<T extends DataSource>(source: T): T {
  if (!source.timeframes.includes('6M')) return source;
  const fetchCandles = source.fetchCandles.bind(source);
  const subscribe = source.subscribe.bind(source);
  const halfYears = async (symbol: string, options: FetchCandlesOptions = {}): Promise<Candle[]> => {
    const months = await fetchCandles(symbol, '1M', { ...options, limit: Math.min((options.limit ?? 100) * 6 + 6, 1000) });
    return resampleCandles(months, '6M');
  };
  return Object.assign(source, {
    fetchCandles: (symbol: string, timeframe: Parameters<T['fetchCandles']>[1], options?: FetchCandlesOptions) =>
      timeframe === '6M' ? halfYears(symbol, options) : fetchCandles(symbol, timeframe, options),
    subscribe: (symbol: string, timeframe: Parameters<T['subscribe']>[1], onCandle: (c: Candle) => void, options: SubscribeOptions = {}) =>
      timeframe === '6M'
        ? startPolling({
            intervalMs: 60_000,
            poll: async () => (await halfYears(symbol, { limit: 2 })).slice(-1),
            onCandle,
            onStatus: options.onStatus,
            onError: options.onError,
          })
        : subscribe(symbol, timeframe, onCandle, options),
  });
}
