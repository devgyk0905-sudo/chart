import { precisionFromIncrement, type TimeframeId, type BaseTimeframeId } from './timeframes';
import { defaultWebSocketFactory, openManagedSocket } from './socket';
import { RateLimiter, requestJson, type Problem } from './http';
import type { Candle, DataSource, FetchCandlesOptions, FetchLike, SubscribeOptions, SymbolMeta, WebSocketFactory } from './types';

/**
 * Bybit market data (v5 public API). No key needed. Spot pairs use their plain name (BTCUSDT);
 * USDT perpetuals carry TradingView's ".P" suffix (BTCUSDT.P) and come from the linear market.
 */

/** Market and API symbol of an s.candle Bybit symbol. */
export function bybitMarket(symbol: string): { category: 'spot' | 'linear'; api: string } {
  const s = symbol.toUpperCase();
  return s.endsWith('.P') ? { category: 'linear', api: s.slice(0, -2) } : { category: 'spot', api: s };
}

const INTERVALS: Record<BaseTimeframeId, string> = {
  '1m': '1',
  '5m': '5',
  '15m': '15',
  '1h': '60',
  '4h': '240',
  '1D': 'D',
  '1W': 'W',
  '1M': 'M',
};

export const BYBIT_MAX_LIMIT = 1000;

export function bybitInterval(timeframe: TimeframeId): string {
  return INTERVALS[timeframe as BaseTimeframeId];
}

/** One row of /v5/market/kline: [start, open, high, low, close, volume, turnover], all strings. */
export function parseBybitKline(row: unknown): Candle {
  if (!Array.isArray(row) || row.length < 6) throw new Error('Unexpected kline row from Bybit');
  const candle: Candle = {
    time: Number(row[0]),
    open: Number(row[1]),
    high: Number(row[2]),
    low: Number(row[3]),
    close: Number(row[4]),
    volume: Number(row[5]),
  };
  if (!Object.values(candle).every(Number.isFinite)) throw new Error('Kline row from Bybit contains non-numeric values');
  return candle;
}

/** A websocket kline push: { topic: 'kline.60.BTCUSDT', data: [{ start, open, ... }] }. */
export function parseBybitStream(message: unknown, topic: string): Candle[] {
  const msg = message as { topic?: string; data?: Array<Record<string, unknown>> };
  if (!msg || msg.topic !== topic || !Array.isArray(msg.data)) return [];
  const out: Candle[] = [];
  for (const k of msg.data) {
    const candle: Candle = {
      time: Number(k.start),
      open: Number(k.open),
      high: Number(k.high),
      low: Number(k.low),
      close: Number(k.close),
      volume: Number(k.volume),
    };
    if (Object.values(candle).every(Number.isFinite)) out.push(candle);
  }
  return out.sort((a, b) => a.time - b.time);
}

interface BybitInstrument {
  symbol: string;
  baseCoin: string;
  quoteCoin: string;
  status: string;
  priceFilter?: { tickSize?: string };
  lotSizeFilter?: { basePrecision?: string; qtyStep?: string };
  contractType?: string;
}

export function parseBybitInstruments(json: unknown, category: 'spot' | 'linear' = 'spot'): SymbolMeta[] {
  const list = (json as { result?: { list?: BybitInstrument[] } })?.result?.list;
  if (!Array.isArray(list)) throw new Error('Unexpected instruments payload from Bybit');
  return list
    .filter((s) => s.status === 'Trading' && (category === 'spot' || s.contractType === undefined || s.contractType === 'LinearPerpetual'))
    .map((s) => {
      const step = s.lotSizeFilter?.basePrecision ?? s.lotSizeFilter?.qtyStep;
      const meta: SymbolMeta = {
        symbol: category === 'linear' ? `${s.symbol}.P` : s.symbol,
        base: s.baseCoin,
        quote: s.quoteCoin,
        pricePrecision: s.priceFilter?.tickSize ? precisionFromIncrement(s.priceFilter.tickSize) : 2,
        volumePrecision: step ? precisionFromIncrement(step) : 4,
        market: 'crypto' as const,
      };
      if (category === 'linear') meta.name = `${s.baseCoin}${s.quoteCoin} 무기한 선물`;
      return meta;
    })
    .sort((a, b) => a.symbol.localeCompare(b.symbol));
}

/** Bybit reports errors in `retCode` with HTTP 200. 10006 is its rate limit code. */
export function classifyBybit(status: number, body: unknown): Problem | null {
  if (status === 403) return { kind: 'plan', message: 'Bybit refused the request. It blocks some regions.' };
  if (status === 429) return { kind: 'rate' };
  const b = body as { retCode?: number; retMsg?: string } | null;
  if (b && typeof b.retCode === 'number' && b.retCode !== 0) {
    if (b.retCode === 10006 || b.retCode === 10018) return { kind: 'rate' };
    if (b.retCode === 10001 && /symbol/i.test(b.retMsg ?? '')) return { kind: 'not-found', message: 'Bybit does not list this symbol.' };
    return { kind: 'bad-request', message: `Bybit: ${b.retMsg ?? `error ${b.retCode}`}` };
  }
  return null;
}

export interface BybitOptions {
  fetch?: FetchLike;
  webSocketFactory?: WebSocketFactory;
  restBase?: string;
  wsUrl?: string;
  now?: () => number;
}

export class BybitSource implements DataSource {
  readonly id = 'bybit';
  readonly name = 'Bybit';
  readonly timeframes: readonly TimeframeId[] = ['1m', '5m', '15m', '1h', '4h', '1D', '1W', '1M'];
  readonly markets = ['crypto'] as const;
  readonly freshness = 'live' as const;

  private readonly fetchFn: FetchLike;
  private readonly wsFactory: WebSocketFactory;
  private readonly restBase: string;
  private readonly wsUrl: string;
  private readonly limiter: RateLimiter;

  constructor(options: BybitOptions = {}) {
    this.fetchFn = options.fetch ?? ((input, init) => fetch(input, init));
    this.wsFactory = options.webSocketFactory ?? defaultWebSocketFactory;
    this.restBase = options.restBase ?? 'https://api.bybit.com';
    this.wsUrl = options.wsUrl ?? 'wss://stream.bybit.com/v5/public/spot';
    this.limiter = new RateLimiter({ now: options.now });
  }

  private get(path: string): Promise<unknown> {
    return requestJson({ url: `${this.restBase}${path}`, provider: 'Bybit', fetch: this.fetchFn, limiter: this.limiter, classify: classifyBybit });
  }

  async listSymbols(): Promise<SymbolMeta[]> {
    const spot = parseBybitInstruments(await this.get('/v5/market/instruments-info?category=spot'));
    let perps: SymbolMeta[] = [];
    try {
      perps = parseBybitInstruments(await this.get('/v5/market/instruments-info?category=linear&limit=1000'), 'linear');
    } catch {
      /* spot still works without the perpetual list */
    }
    return [...spot, ...perps];
  }

  async getSymbol(symbol: string): Promise<SymbolMeta | null> {
    try {
      const m = bybitMarket(symbol);
      const json = await this.get(`/v5/market/instruments-info?category=${m.category}&symbol=${encodeURIComponent(m.api)}`);
      return parseBybitInstruments(json, m.category)[0] ?? null;
    } catch {
      return null;
    }
  }

  async fetchCandles(symbol: string, timeframe: TimeframeId, options: FetchCandlesOptions = {}): Promise<Candle[]> {
    const limit = Math.max(1, Math.min(options.limit ?? 500, BYBIT_MAX_LIMIT));
    const m = bybitMarket(symbol);
    const params = new URLSearchParams({ category: m.category, symbol: m.api, interval: bybitInterval(timeframe), limit: String(limit) });
    // `end` is inclusive on the bar start time.
    if (options.before !== undefined) params.set('end', String(options.before - 1));
    const json = (await this.get(`/v5/market/kline?${params.toString()}`)) as { result?: { list?: unknown[] } };
    const list = json?.result?.list;
    if (!Array.isArray(list)) throw new Error('Unexpected kline payload from Bybit');
    const before = options.before;
    return list
      .map(parseBybitKline)
      .filter((c) => before === undefined || c.time < before)
      .sort((a, b) => a.time - b.time);
  }

  subscribe(symbol: string, timeframe: TimeframeId, onCandle: (candle: Candle) => void, options: SubscribeOptions = {}): () => void {
    const m = bybitMarket(symbol);
    const topic = `kline.${bybitInterval(timeframe)}.${m.api}`;
    return openManagedSocket({
      url: m.category === 'linear' ? this.wsUrl.replace(/\/spot$/, '/linear') : this.wsUrl,
      factory: this.wsFactory,
      onStatus: options.onStatus,
      // Bybit closes connections that stay quiet for more than about 30 s.
      heartbeat: { intervalMs: 20_000, message: JSON.stringify({ op: 'ping' }) },
      onOpen: (ws) => ws.send(JSON.stringify({ op: 'subscribe', args: [topic] })),
      onMessage: (data) => {
        let parsed: unknown;
        try {
          parsed = JSON.parse(data);
        } catch {
          return;
        }
        for (const candle of parseBybitStream(parsed, topic)) onCandle(candle);
      },
    });
  }
}
