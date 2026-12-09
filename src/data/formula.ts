/**
 * 수식 차트 (TradingView's spread charts): a chart of a formula over other symbols, such as
 * `binance:BTCUSDT/binance:ETHUSDT` or `(bybit:BTCUSDT.P-binance:BTCUSDT)*100`. Each symbol is
 * written `source:SYMBOL`; one written without a source is read in the chart's current source
 * when it is typed into symbol search.
 *
 * Bars: open and close are the formula over the legs' opens and closes; high and low are the
 * highest and lowest of the formula over opens, highs, lows and closes (as TradingView does), so
 * a bar always holds its open and close. Only times every leg has a bar for are kept.
 */
import type { TimeframeId } from './timeframes';
import type { Candle, DataSource, FetchCandlesOptions, SubscribeOptions, SymbolMeta } from './types';

export type Expr =
  | { k: 'num'; v: number }
  | { k: 'sym'; source: string; symbol: string }
  | { k: 'neg'; a: Expr }
  | { k: 'op'; op: '+' | '-' | '*' | '/'; a: Expr; b: Expr };

export interface Leg {
  source: string;
  symbol: string;
}

/** Parses a formula. `defaultSource` is used for symbols written without `source:`. Throws on bad input. */
export function parseFormula(text: string, defaultSource?: string): Expr {
  const s = text.trim();
  let i = 0;
  const ws = () => {
    while (i < s.length && /\s/.test(s[i])) i++;
  };
  const fail = (msg: string): never => {
    throw new Error(`${msg} (${i + 1}번째 글자)`);
  };
  const primary = (): Expr => {
    ws();
    const c = s[i];
    if (c === '(') {
      i++;
      const e = sum();
      ws();
      if (s[i] !== ')') fail('닫는 괄호가 없습니다');
      i++;
      return e;
    }
    if (c === '-') {
      i++;
      return { k: 'neg', a: primary() };
    }
    const num = /^\d+(?:\.\d+)?(?![A-Za-z0-9_.:])/.exec(s.slice(i));
    // Six digits are a Korean stock code (005930), not a number; write 100000.0 for the number.
    if (num && !/^\d{6}$/.test(num[0])) {
      i += num[0].length;
      return { k: 'num', v: Number(num[0]) };
    }
    // source:SYMBOL or SYMBOL (letters, digits, '.', '_', '!')
    // Coinbase and OKX write pairs with a hyphen (BTC-USD, BTC-USDT-SWAP): there a hyphen
    // between letters is part of the symbol, and subtraction needs spaces around it.
    const pre = /^([a-z][a-z0-9_]*):/.exec(s.slice(i));
    const src = pre?.[1] ?? defaultSource;
    const hyphenated = src === 'coinbase' || src === 'okx';
    const m = (hyphenated ? /^(?:([a-z][a-z0-9_]*):)?([A-Za-z0-9][A-Za-z0-9._!]*(?:-[A-Za-z0-9][A-Za-z0-9._!]*)*)/ : /^(?:([a-z][a-z0-9_]*):)?([A-Za-z0-9][A-Za-z0-9._!]*)/).exec(s.slice(i));
    if (!m) fail('종목이나 숫자가 와야 합니다');
    i += m![0].length;
    const source = m![1] ?? defaultSource;
    if (!source) fail(`${m![2]}의 거래소를 알 수 없습니다 (예: binance:${m![2]})`);
    return { k: 'sym', source: source!, symbol: m![2].toUpperCase() };
  };
  const product = (): Expr => {
    let e = primary();
    for (;;) {
      ws();
      const op = s[i];
      if (op !== '*' && op !== '/') return e;
      i++;
      e = { k: 'op', op, a: e, b: primary() };
    }
  };
  const sum = (): Expr => {
    let e = product();
    for (;;) {
      ws();
      const op = s[i];
      if (op !== '+' && op !== '-') return e;
      i++;
      e = { k: 'op', op, a: e, b: product() };
    }
  };
  if (!s) fail('수식이 비어 있습니다');
  const e = sum();
  ws();
  if (i < s.length) fail(`'${s[i]}'를 읽을 수 없습니다`);
  if (legsOf(e).length === 0) throw new Error('종목이 하나 이상 있어야 합니다');
  return e;
}

/** True when the text looks like a formula (an operator between terms), not a plain symbol. */
export function looksLikeFormula(text: string): boolean {
  return /[A-Za-z0-9)]\s*[*/+]\s*[A-Za-z0-9(]|[A-Za-z0-9)]\s+-\s+[A-Za-z0-9(]|^\(|\)\s*[-*/+]/.test(text.trim());
}

export function legsOf(e: Expr, out: Leg[] = []): Leg[] {
  if (e.k === 'sym') {
    if (!out.some((l) => l.source === e.source && l.symbol === e.symbol)) out.push({ source: e.source, symbol: e.symbol });
  } else if (e.k === 'neg') legsOf(e.a, out);
  else if (e.k === 'op') {
    legsOf(e.a, out);
    legsOf(e.b, out);
  }
  return out;
}

/** The formula written back with every symbol as `source:SYMBOL`: the chart's symbol id. */
export function formatFormula(e: Expr, parent = 0): string {
  const prec = (x: Expr) => (x.k === 'op' ? (x.op === '+' || x.op === '-' ? 1 : 2) : 3);
  switch (e.k) {
    case 'num':
      return String(e.v);
    case 'sym':
      return `${e.source}:${e.symbol}`;
    case 'neg':
      return `-${formatFormula(e.a, 3)}`;
    case 'op': {
      const p = prec(e);
      const text = `${formatFormula(e.a, p)}${e.op}${formatFormula(e.b, e.op === '-' || e.op === '/' ? p + 1 : p)}`;
      return p < parent ? `(${text})` : text;
    }
  }
}

/** The formula's value for one set of leg prices (keyed `source:SYMBOL`). NaN when a leg is missing or a division is by zero. */
export function evaluate(e: Expr, prices: ReadonlyMap<string, number>): number {
  switch (e.k) {
    case 'num':
      return e.v;
    case 'sym':
      return prices.get(`${e.source}:${e.symbol}`) ?? NaN;
    case 'neg':
      return -evaluate(e.a, prices);
    case 'op': {
      const a = evaluate(e.a, prices);
      const b = evaluate(e.b, prices);
      if (e.op === '+') return a + b;
      if (e.op === '-') return a - b;
      if (e.op === '*') return a * b;
      return b === 0 ? NaN : a / b;
    }
  }
}

const legKey = (l: Leg) => `${l.source}:${l.symbol}`;

/** One formula bar from one bar of each leg (all at the same time). Null when it cannot be computed. */
export function combineBar(e: Expr, legs: readonly Leg[], bars: readonly Candle[], time: number): Candle | null {
  const at = (field: 'open' | 'high' | 'low' | 'close') => evaluate(e, new Map(legs.map((l, j) => [legKey(l), bars[j][field]])));
  const open = at('open');
  const close = at('close');
  const values = [open, close, at('high'), at('low')];
  if (!values.every(Number.isFinite)) return null;
  return { time, open, high: Math.max(...values), low: Math.min(...values), close, volume: 0 };
}

/** Formula bars at the times every leg has a bar for, oldest first. */
export function combineSeries(e: Expr, legs: readonly Leg[], series: ReadonlyArray<readonly Candle[]>): Candle[] {
  const maps = series.map((bars) => new Map(bars.map((b) => [b.time, b])));
  const out: Candle[] = [];
  for (const b of series[0] ?? []) {
    const row = maps.map((m) => m.get(b.time));
    if (row.some((x) => !x)) continue;
    const bar = combineBar(e, legs, row as Candle[], b.time);
    if (bar) out.push(bar);
  }
  return out;
}

/** Decimals for a formula's prices: enough to show about five significant digits of `sample`. */
export function formulaPrecision(sample: number): number {
  if (!Number.isFinite(sample) || sample === 0) return 4;
  const digits = Math.floor(Math.log10(Math.abs(sample)));
  return Math.max(0, Math.min(8, 4 - digits));
}

export class FormulaSource implements DataSource {
  readonly id = 'formula';
  readonly name = '수식';
  readonly markets = ['index'] as const;
  readonly note = '두 종목 이상을 계산한 차트 (예: BTCUSDT/ETHUSDT)';

  constructor(
    private readonly resolve: (id: string) => DataSource | undefined,
    private readonly allTimeframes: () => readonly TimeframeId[],
  ) {}

  /** Every timeframe, custom ones included (they are registered after start-up). */
  get timeframes(): readonly TimeframeId[] {
    return this.allTimeframes();
  }

  private parse(symbol: string): { e: Expr; legs: Leg[]; sources: DataSource[] } {
    const e = parseFormula(symbol);
    const legs = legsOf(e);
    const sources = legs.map((l) => {
      const src = l.source === this.id ? undefined : this.resolve(l.source);
      if (!src) throw new Error(`알 수 없는 거래소입니다: ${l.source}`);
      return src;
    });
    return { e, legs, sources };
  }

  timeframesFor(symbol: string): readonly TimeframeId[] {
    try {
      const { legs, sources } = this.parse(symbol);
      return this.timeframes.filter((tf) => sources.every((s, j) => (s.timeframesFor?.(legs[j].symbol) ?? s.timeframes).includes(tf)));
    } catch {
      return this.timeframes;
    }
  }

  async listSymbols(): Promise<SymbolMeta[]> {
    return [];
  }

  /** The typed formula as one result, its symbols checked against their sources. */
  async search(query: string, defaultSource?: string): Promise<SymbolMeta[]> {
    const e = parseFormula(query, defaultSource);
    const text = formatFormula(e);
    const meta = await this.getSymbol(text);
    return meta ? [meta] : [];
  }

  async getSymbol(symbol: string): Promise<SymbolMeta | null> {
    const { e, legs, sources } = this.parse(symbol);
    const metas = await Promise.all(sources.map((s, j) => s.getSymbol(legs[j].symbol)));
    const missing = metas.findIndex((m) => !m);
    if (missing >= 0) throw new Error(`${legs[missing].source}에 ${legs[missing].symbol} 종목이 없습니다`);
    // Decimals from the formula's current value (about five significant digits).
    const text = formatFormula(e);
    let precision = 4;
    try {
      const last = await Promise.all(sources.map((s, j) => s.fetchCandles(legs[j].symbol, '1D' as TimeframeId, { limit: 2 })));
      const bars = combineSeries(e, legs, last);
      if (bars.length) precision = formulaPrecision(bars[bars.length - 1].close);
    } catch {
      /* keep 4 */
    }
    return {
      symbol: text,
      base: text,
      quote: '',
      pricePrecision: precision,
      volumePrecision: 0,
      market: 'index',
      name: '수식 차트',
    };
  }

  async fetchCandles(symbol: string, timeframe: TimeframeId, options?: FetchCandlesOptions): Promise<Candle[]> {
    const { e, legs, sources } = this.parse(symbol);
    const series = await Promise.all(sources.map((s, j) => s.fetchCandles(legs[j].symbol, timeframe, options)));
    return combineSeries(e, legs, series);
  }

  subscribe(symbol: string, timeframe: TimeframeId, onCandle: (candle: Candle) => void, options?: SubscribeOptions): () => void {
    let parsed: ReturnType<FormulaSource['parse']>;
    try {
      parsed = this.parse(symbol);
    } catch (err) {
      options?.onError?.((err as Error).message);
      return () => {};
    }
    const { e, legs, sources } = parsed;
    const latest: Array<Candle | undefined> = legs.map(() => undefined);
    const statuses = legs.map(() => 'connecting' as string);
    // Each leg's newest bar; a formula bar goes out once every leg has one, at the newest time
    // (a leg that has not started its new bar yet counts with its last one).
    const emit = () => {
      if (latest.some((c) => !c)) return;
      const bars = latest as Candle[];
      const time = Math.max(...bars.map((b) => b.time));
      const bar = combineBar(e, legs, bars, time);
      if (bar) onCandle(bar);
    };
    const offs = sources.map((s, j) =>
      s.subscribe(
        legs[j].symbol,
        timeframe,
        (c) => {
          latest[j] = c;
          emit();
        },
        {
          onStatus: (st) => {
            statuses[j] = st;
            // The formula is only as live as its slowest leg.
            const order = ['closed', 'reconnecting', 'connecting', 'delayed', 'polling', 'static', 'live'];
            const worst = statuses.reduce((a, b) => (order.indexOf(a) <= order.indexOf(b) ? a : b));
            options?.onStatus?.(worst as never);
          },
          onError: options?.onError,
        },
      ),
    );
    return () => offs.forEach((off) => off());
  }
}
