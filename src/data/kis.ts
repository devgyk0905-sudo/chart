import type { TimeframeId } from './timeframes';
import { TtlCache, missingKeyError, requestJson } from './http';
import { keyStore, type KeyValues } from './keys';
import { startPolling } from './live';
import type { Candle, DataSource, FetchCandlesOptions, FetchLike, SourceAuth, SubscribeOptions, SymbolMeta } from './types';

/**
 * 한국투자증권 (Korea Investment & Securities): Korean stocks, ETFs and indexes through the
 * s.candle relay (/api/kis on the same Vercel deployment). The relay keeps the KIS app key and
 * secret; the browser only holds the relay passcode. KIS has no CORS, so there is no direct path.
 * Prices refresh by polling once a minute.
 */

interface Listing {
  code: string;
  name: string;
  market: string;
  group: string;
}

/** Index codes are four digits (0001 KOSPI); stock and ETF codes are six characters. */
export const isKisIndex = (symbol: string) => /^\d{4}$/.test(symbol);

const NAMES_KEY = 'scandle.kis.names';
let names: Record<string, string> | null = null;
function nameStore(): Record<string, string> {
  if (names) return names;
  try {
    names = JSON.parse(localStorage.getItem(NAMES_KEY) ?? '{}') ?? {};
  } catch {
    names = {};
  }
  return names!;
}
function rememberName(code: string, name: string): void {
  const store = nameStore();
  if (!name || store[code] === name) return;
  store[code] = name;
  try {
    localStorage.setItem(NAMES_KEY, JSON.stringify(store));
  } catch {
    /* storage full or blocked: names just stay codes */
  }
}

/** Korean name of a KIS code seen before (search, chart), e.g. 005930 → 삼성전자. */
export function kisName(code: string): string | undefined {
  return nameStore()[code];
}

/** Market label shown next to a KIS code: 코스피, 코스닥 or KRX 지수. */
export function kisMarketLabel(meta: SymbolMeta): string {
  return meta.exchange === 'KOSDAQ' ? '코스닥' : meta.exchange === 'KOSPI' ? '코스피' : (meta.exchange ?? 'KRX');
}

export function kisMeta(l: Listing): SymbolMeta {
  const index = l.group === 'IX' || isKisIndex(l.code);
  rememberName(l.code, l.name);
  return {
    symbol: l.code,
    base: l.name || l.code,
    quote: 'KRW',
    name: l.name,
    exchange: index ? 'KRX 지수' : l.market,
    market: index ? 'index' : l.group === 'EF' ? 'etf' : 'stock',
    pricePrecision: index ? 2 : 0,
    volumePrecision: 0,
  };
}

const POPULAR: SymbolMeta[] = [
  { code: '0001', name: '코스피', market: 'KOSPI', group: 'IX' },
  { code: '1001', name: '코스닥', market: 'KOSDAQ', group: 'IX' },
  { code: '005930', name: '삼성전자', market: 'KOSPI', group: 'ST' },
  { code: '000660', name: 'SK하이닉스', market: 'KOSPI', group: 'ST' },
].map(kisMeta);

/** Gap between relay calls from this browser. */
export const KIS_GAP_MS = 250;

export interface KisOptions {
  fetch?: FetchLike;
  base?: string;
  keys?: () => KeyValues | null;
}

export class KisSource implements DataSource {
  readonly id = 'kis';
  readonly name = '한국투자증권';
  readonly timeframes: readonly TimeframeId[] = ['1m', '5m', '15m', '1h', '4h', '1D', '1W', '1M', '6M'];
  readonly markets = ['stock', 'etf', 'index'] as const;
  readonly freshness = 'live' as const;
  readonly note = '국내 주식·ETF·지수. 분봉은 최근 1년까지, 1분마다 갱신';
  readonly auth: SourceAuth = {
    fields: [{ id: 'passcode', label: '접속 비밀번호', secret: true, placeholder: 'Vercel에 넣은 SCANDLE_PASSCODE' }],
    signupUrl: 'https://apiportal.koreainvestment.com/',
    plan: '한투 키는 Vercel 환경 변수에만 저장됩니다. 여기에는 중계 서버 비밀번호만 넣습니다.',
  };

  private readonly fetchFn: FetchLike;
  private readonly base: string;
  private readonly keys: () => KeyValues | null;
  private readonly cache = new TtlCache<unknown>(20_000, 100);
  private readonly searchCache = new TtlCache<unknown>(10 * 60_000, 100);

  constructor(options: KisOptions = {}) {
    this.fetchFn = options.fetch ?? ((input, init) => fetch(input, init));
    this.base = options.base ?? '/api/kis';
    this.keys = options.keys ?? (() => keyStore().get(this.id));
  }

  timeframesFor(symbol: string): readonly TimeframeId[] {
    // KIS serves index minute bars from a different endpoint the relay does not use yet.
    return isKisIndex(symbol) ? ['1D', '1W', '1M', '6M'] : this.timeframes;
  }

  /** KIS allows only a few calls per second per app, so relay calls go out one at a time. */
  private queue: Promise<unknown> = Promise.resolve();

  private get(params: Record<string, string>, opts: { search?: boolean; noCache?: boolean } = {}): Promise<unknown> {
    const passcode = this.keys()?.passcode;
    if (!passcode) throw missingKeyError(this.name);
    const run = () => this.send(params, opts, passcode);
    const next = this.queue.then(run, run);
    // Keep a short gap after each call; a failed call must not stop the ones behind it.
    this.queue = next.then(
      () => new Promise((r) => setTimeout(r, KIS_GAP_MS)),
      () => new Promise((r) => setTimeout(r, KIS_GAP_MS)),
    );
    return next;
  }

  private send(params: Record<string, string>, opts: { search?: boolean; noCache?: boolean }, passcode: string): Promise<unknown> {
    return requestJson({
      url: `${this.base}?${new URLSearchParams(params).toString()}`,
      provider: this.name,
      fetch: this.fetchFn,
      headers: { 'x-scandle-passcode': passcode },
      cache: opts.noCache ? undefined : opts.search ? this.searchCache : this.cache,
      classify: (status, body) => {
        const error = (body as { error?: string } | null)?.error;
        if (status === 401) return { kind: 'auth', message: error ?? '접속 비밀번호가 맞지 않습니다. 데이터 출처에서 확인해 주세요.' };
        if (status >= 400) return { kind: status >= 500 ? 'server' : 'bad-request', message: error ?? `한투 중계 서버 오류 (${status})` };
        return null;
      },
    });
  }

  async listSymbols(): Promise<SymbolMeta[]> {
    return [...POPULAR];
  }

  async search(query: string): Promise<SymbolMeta[]> {
    const json = (await this.get({ fn: 'search', q: query.trim() }, { search: true })) as { symbols?: Listing[] };
    return (json.symbols ?? []).map(kisMeta);
  }

  async getSymbol(symbol: string): Promise<SymbolMeta | null> {
    const popular = POPULAR.find((s) => s.symbol === symbol);
    if (popular) return popular;
    try {
      const json = (await this.get({ fn: 'symbol', code: symbol }, { search: true })) as { symbol?: Listing | null };
      return json.symbol ? kisMeta(json.symbol) : null;
    } catch {
      return null;
    }
  }

  async testConnection(): Promise<string> {
    await this.get({ fn: 'ping' }, { noCache: true });
    return '연결되었습니다. 한투 토큰 발급까지 확인했습니다.';
  }

  async fetchCandles(symbol: string, timeframe: TimeframeId, options: FetchCandlesOptions = {}): Promise<Candle[]> {
    const params: Record<string, string> = { fn: 'candles', code: symbol, tf: timeframe, limit: String(Math.min(options.limit ?? 300, 600)) };
    if (isKisIndex(symbol)) params.type = 'index';
    if (options.before !== undefined) params.before = String(options.before);
    const json = (await this.get(params)) as { bars?: Candle[] };
    const bars = (json.bars ?? []).filter((b) => Number.isFinite(b.time) && Number.isFinite(b.close));
    const before = options.before;
    return before === undefined ? bars : bars.filter((b) => b.time < before);
  }

  subscribe(symbol: string, timeframe: TimeframeId, onCandle: (candle: Candle) => void, options: SubscribeOptions = {}): () => void {
    try {
      if (!this.keys()?.passcode) throw missingKeyError(this.name);
    } catch (error) {
      options.onError?.((error as Error).message);
      options.onStatus?.('closed');
      return () => undefined;
    }
    return startPolling({
      intervalMs: 60_000,
      poll: async () => {
        const params: Record<string, string> = { fn: 'candles', code: symbol, tf: timeframe, limit: '2' };
        if (isKisIndex(symbol)) params.type = 'index';
        const json = (await this.get(params, { noCache: true })) as { bars?: Candle[] };
        return json.bars ?? [];
      },
      onCandle,
      onStatus: options.onStatus,
      onError: options.onError,
    });
  }
}
