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

/** Overseas indexes and the dollar-won rate the relay serves (FHKST03030100). */
export const KIS_OVERSEAS: Record<string, string> = {
  COMP: '나스닥 종합',
  NDX: '나스닥 100',
  SPX: 'S&P 500',
  '.DJI': '다우존스',
  USDKRW: '달러/원 환율',
};
const OVERSEAS_WORDS: Record<string, string[]> = {
  COMP: ['나스닥', 'NASDAQ', 'IXIC', 'COMP'],
  NDX: ['나스닥100', '나스닥 100', 'NDX', 'NASDAQ100'],
  SPX: ['S&P', 'SPX', 'SP500', '에스앤피'],
  '.DJI': ['다우', 'DOW', 'DJI'],
  USDKRW: ['환율', '달러', '원달러', '달러원', 'USD', 'KRW', 'USDKRW'],
};

/** What kind of KIS symbol this is: a Korean index, a Korean stock or ETF, an overseas index or rate, or a US ticker. */
export function kisKind(symbol: string): 'index' | 'stock' | 'overseas' | 'us' {
  if (isKisIndex(symbol)) return 'index';
  if (KIS_OVERSEAS[symbol]) return 'overseas';
  if (/^[0-9][0-9A-Z]{5}$/.test(symbol)) return 'stock';
  return 'us';
}

/** US tickers are letters (BRK.B has a dot); Korean codes start with a digit. */
const US_TICKER = /^[A-Za-z][A-Za-z.]{0,9}$/;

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
  const kind = kisKind(l.code);
  if (kind === 'us' || kind === 'overseas') {
    if (kind === 'overseas') rememberName(l.code, l.name);
    return {
      symbol: l.code,
      base: kind === 'overseas' ? l.name : l.code,
      quote: kind === 'overseas' && l.code === 'USDKRW' ? 'KRW' : 'USD',
      name: l.name,
      exchange: kind === 'overseas' ? '해외 지수' : '미국',
      market: kind === 'overseas' ? 'index' : 'stock',
      pricePrecision: 2,
      volumePrecision: 0,
    };
  }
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

/** Resolves at once when the page is shown, else when it is next shown. */
function whenVisible(): Promise<void> {
  if (typeof document === 'undefined' || !document.hidden) return Promise.resolve();
  return new Promise((resolve) => {
    const on = () => {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', on);
      resolve();
    };
    document.addEventListener('visibilitychange', on);
  });
}

export class KisSource implements DataSource {
  readonly id = 'kis';
  readonly name = '한국투자증권';
  readonly timeframes: readonly TimeframeId[] = ['1m', '5m', '15m', '1h', '4h', '1D', '1W', '1M'];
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
    // Minute bars come only for Korean stocks; indexes and overseas symbols start at daily.
    return kisKind(symbol) === 'stock' ? this.timeframes : ['1D', '1W', '1M'];
  }

  /** KIS allows only a few calls per second per app, so relay calls go out one at a time. */
  private queue: Promise<unknown> = Promise.resolve();

  private get(params: Record<string, string>, opts: { search?: boolean; noCache?: boolean } = {}): Promise<unknown> {
    const passcode = this.keys()?.passcode;
    if (!passcode) throw missingKeyError(this.name);
    // While the tab is hidden, KIS calls wait: nothing on screen needs them, and each one counts
    // against the per-second limit shared with every other open tab.
    const run = async () => {
      await whenVisible();
      return this.send(params, opts, passcode);
    };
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
    const q = query.trim();
    const upper = q.toUpperCase().replace(/\s+/g, '');
    const overseas = Object.keys(KIS_OVERSEAS)
      .filter((code) => upper && OVERSEAS_WORDS[code].some((w) => w.toUpperCase().replace(/\s+/g, '').startsWith(upper) || upper.startsWith(w.toUpperCase().replace(/\s+/g, ''))))
      .map((code) => kisMeta({ code, name: KIS_OVERSEAS[code], market: '해외', group: 'OV' }));
    // A typed US ticker is offered as is; the relay finds its exchange (NASDAQ, NYSE or NYSE American).
    const us = US_TICKER.test(q) && !KIS_OVERSEAS[upper] ? [kisMeta({ code: upper, name: `${upper} (미국 주식·ETF)`, market: '미국', group: 'US' })] : [];
    let domestic: SymbolMeta[] = [];
    try {
      const json = (await this.get({ fn: 'search', q }, { search: true })) as { symbols?: Listing[] };
      domestic = (json.symbols ?? []).map(kisMeta);
    } catch (error) {
      if (overseas.length === 0 && us.length === 0) throw error;
    }
    return [...overseas, ...us, ...domestic];
  }

  async getSymbol(symbol: string): Promise<SymbolMeta | null> {
    const popular = POPULAR.find((s) => s.symbol === symbol);
    if (popular) return popular;
    const kind = kisKind(symbol);
    if (kind === 'overseas') return kisMeta({ code: symbol, name: KIS_OVERSEAS[symbol], market: '해외', group: 'OV' });
    if (kind === 'us') return US_TICKER.test(symbol) ? kisMeta({ code: symbol.toUpperCase(), name: symbol.toUpperCase(), market: '미국', group: 'US' }) : null;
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
    params.type = kisKind(symbol);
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
        params.type = kisKind(symbol);
        const json = (await this.get(params, { noCache: true })) as { bars?: Candle[] };
        return json.bars ?? [];
      },
      onCandle,
      onStatus: options.onStatus,
      onError: options.onError,
    });
  }
}
