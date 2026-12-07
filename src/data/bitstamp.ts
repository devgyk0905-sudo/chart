import { aggregateCandles, applyTrade } from './coinbase';
import { bucketStart, getTimeframe, type TimeframeId } from './timeframes';
import { defaultWebSocketFactory, openManagedSocket } from './socket';
import type { Candle, DataSource, FetchCandlesOptions, FetchLike, SubscribeOptions, SymbolMeta, WebSocketFactory } from './types';

/**
 * Bitstamp (TradingView's BITSTAMP:ETHUSD and so on). Public API, no key; the browser can call it
 * directly. Symbols are written as TradingView does: ETHUSD, BTCUSD, ETHBTC.
 */

/** Bitstamp returns at most 1000 bars per OHLC request. */
export const BITSTAMP_MAX_BARS = 1000;

const SECOND = 1000;

/** Native step (seconds) and how many native bars make one requested bar. */
const STEP: Partial<Record<TimeframeId, { step: number; factor: number }>> = {
  '1m': { step: 60, factor: 1 },
  '5m': { step: 300, factor: 1 },
  '15m': { step: 900, factor: 1 },
  '1h': { step: 3600, factor: 1 },
  '4h': { step: 14400, factor: 1 },
  '1D': { step: 86400, factor: 1 },
  '1W': { step: 86400, factor: 7 },
  '1M': { step: 86400, factor: 31 },
};

interface BitstampPair {
  name: string; // "ETH/USD"
  url_symbol: string; // "ethusd"
  base_decimals?: number;
  counter_decimals?: number;
  trading?: string;
  description?: string;
}

export function parseBitstampPairs(json: unknown): SymbolMeta[] {
  if (!Array.isArray(json)) throw new Error('Bitstamp 종목 목록 형식이 예상과 다릅니다');
  return (json as BitstampPair[])
    .filter((p) => p.trading === 'Enabled' && typeof p.name === 'string' && p.name.includes('/'))
    .map((p) => {
      const [base, quote] = p.name.split('/');
      return {
        symbol: `${base}${quote}`,
        base,
        quote,
        pricePrecision: Number.isFinite(p.counter_decimals) ? Number(p.counter_decimals) : 2,
        volumePrecision: Number.isFinite(p.base_decimals) ? Math.min(8, Number(p.base_decimals)) : 4,
        name: p.description,
      };
    })
    .sort((a, b) => a.symbol.localeCompare(b.symbol));
}

export function parseBitstampOhlc(json: unknown): Candle[] {
  const rows = (json as { data?: { ohlc?: unknown } })?.data?.ohlc;
  if (!Array.isArray(rows)) throw new Error('Bitstamp 봉 데이터 형식이 예상과 다릅니다');
  return rows
    .map((r: Record<string, string>) => ({
      time: Number(r.timestamp) * SECOND,
      open: Number(r.open),
      high: Number(r.high),
      low: Number(r.low),
      close: Number(r.close),
      volume: Number(r.volume),
    }))
    .filter((c) => Object.values(c).every(Number.isFinite))
    .sort((a, b) => a.time - b.time);
}

export interface BitstampOptions {
  fetch?: FetchLike;
  webSocketFactory?: WebSocketFactory;
  restBase?: string;
  wsUrl?: string;
  now?: () => number;
}

export class BitstampSource implements DataSource {
  readonly id = 'bitstamp';
  readonly name = 'Bitstamp';
  readonly timeframes: readonly TimeframeId[] = ['1m', '5m', '15m', '1h', '4h', '1D', '1W', '1M'];

  private readonly fetchFn: FetchLike;
  private readonly wsFactory: WebSocketFactory;
  private readonly restBase: string;
  private readonly wsUrl: string;
  private readonly now: () => number;

  constructor(options: BitstampOptions = {}) {
    this.fetchFn = options.fetch ?? ((input, init) => fetch(input, init));
    this.wsFactory = options.webSocketFactory ?? defaultWebSocketFactory;
    this.restBase = options.restBase ?? 'https://www.bitstamp.net/api/v2';
    this.wsUrl = options.wsUrl ?? 'wss://ws.bitstamp.net';
    this.now = options.now ?? Date.now;
  }

  private async getJson(path: string): Promise<unknown> {
    const res = await this.fetchFn(`${this.restBase}${path}`);
    if (!res.ok) throw new Error(`Bitstamp 응답 ${res.status}`);
    return res.json();
  }

  async listSymbols(): Promise<SymbolMeta[]> {
    return parseBitstampPairs(await this.getJson('/trading-pairs-info/'));
  }

  async getSymbol(symbol: string): Promise<SymbolMeta | null> {
    const all = await this.listSymbols().catch(() => []);
    return all.find((s) => s.symbol === symbol.toUpperCase()) ?? null;
  }

  async fetchCandles(symbol: string, timeframe: TimeframeId, options: FetchCandlesOptions = {}): Promise<Candle[]> {
    const plan = STEP[timeframe];
    if (!plan) throw new Error(`Bitstamp는 ${getTimeframe(timeframe)?.label ?? timeframe} 봉을 제공하지 않습니다`);
    const want = Math.max(1, Math.min(options.limit ?? 500, Math.floor(BITSTAMP_MAX_BARS / plan.factor)));
    const params = new URLSearchParams({ step: String(plan.step), limit: String(Math.min(BITSTAMP_MAX_BARS, want * plan.factor)) });
    // `before` is exclusive; Bitstamp's `end` is the last bar's start (seconds).
    if (options.before !== undefined) params.set('end', String(Math.floor((bucketStart(timeframe, options.before) - 1) / SECOND)));
    const rows = parseBitstampOhlc(await this.getJson(`/ohlc/${symbol.toLowerCase()}/?${params.toString()}`));
    const bars = plan.factor > 1 ? aggregateCandles(rows, timeframe) : rows;
    return options.before !== undefined ? bars.filter((c) => c.time < options.before!) : bars;
  }

  subscribe(symbol: string, timeframe: TimeframeId, onCandle: (candle: Candle) => void, options: SubscribeOptions = {}): () => void {
    let current: Candle | null = options.seed ? { ...options.seed } : null;
    const channel = `live_trades_${symbol.toLowerCase()}`;
    return openManagedSocket({
      url: this.wsUrl,
      factory: this.wsFactory,
      onStatus: options.onStatus,
      onOpen: (ws) => ws.send(JSON.stringify({ event: 'bts:subscribe', data: { channel } })),
      onMessage: (data) => {
        let msg: { event?: string; channel?: string; data?: { price?: number | string; amount?: number | string; microtimestamp?: string; timestamp?: string } };
        try {
          msg = JSON.parse(data);
        } catch {
          return;
        }
        if (msg.event !== 'trade' || msg.channel !== channel || !msg.data) return;
        const d = msg.data;
        const time = d.microtimestamp ? Number(d.microtimestamp) / 1000 : Number(d.timestamp) * SECOND || this.now();
        const tick = { price: Number(d.price), size: Number(d.amount ?? 0), time };
        if (!Number.isFinite(tick.price) || !Number.isFinite(tick.time)) return;
        current = applyTrade(current, timeframe, tick);
        onCandle({ ...current });
      },
    });
  }
}
