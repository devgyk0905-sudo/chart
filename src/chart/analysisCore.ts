/**
 * Detection for the automatic analysis drawings (analysis.ts draws them): candlestick
 * patterns, zigzag pivots, the auto Fibonacci swing, chart patterns and TPO profiles.
 * Plain functions over bars, no chart engine.
 */
export interface Bar {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

// ------------------------------------------------------------------ candle patterns

export interface CandleMark {
  index: number;
  name: string;
  bullish: boolean;
}

/** Candlestick patterns at each bar (one per bar, the strongest): 3-bar, then 2-bar, then 1-bar. */
export function candlePatterns(bars: readonly Bar[]): CandleMark[] {
  const out: CandleMark[] = [];
  const body = (b: Bar) => Math.abs(b.close - b.open);
  const range = (b: Bar) => b.high - b.low;
  const up = (b: Bar) => b.close > b.open;
  const down = (b: Bar) => b.close < b.open;
  // Average body of the last 14 bars, to tell long bodies from small ones.
  let sum = 0;
  const avg: number[] = [];
  bars.forEach((b, i) => {
    sum += body(b);
    if (i >= 14) sum -= body(bars[i - 14]);
    avg.push(sum / Math.min(i + 1, 14));
  });
  // Trend before a bar: its close against the close five bars before.
  const trend = (i: number) => (i >= 5 ? Math.sign(bars[i - 1].close - bars[i - 5].close) : 0);
  for (let i = 1; i < bars.length; i++) {
    const b = bars[i];
    const p = bars[i - 1];
    const r = range(b);
    if (r <= 0) continue;
    const big = (x: Bar, j: number) => body(x) > avg[j] * 1.2;
    const small = (x: Bar, j: number) => body(x) < avg[j] * 0.5;
    if (i >= 2) {
      const a = bars[i - 2];
      if (down(a) && big(a, i - 2) && small(p, i - 1) && up(b) && b.close > (a.open + a.close) / 2 && trend(i - 1) < 0) {
        out.push({ index: i, name: '샛별형', bullish: true });
        continue;
      }
      if (up(a) && big(a, i - 2) && small(p, i - 1) && down(b) && b.close < (a.open + a.close) / 2 && trend(i - 1) > 0) {
        out.push({ index: i, name: '석별형', bullish: false });
        continue;
      }
    }
    if (down(p) && up(b) && b.open <= p.close && b.close >= p.open && body(b) > body(p) && trend(i) < 0) {
      out.push({ index: i, name: '상승 장악형', bullish: true });
      continue;
    }
    if (up(p) && down(b) && b.open >= p.close && b.close <= p.open && body(b) > body(p) && trend(i) > 0) {
      out.push({ index: i, name: '하락 장악형', bullish: false });
      continue;
    }
    const top = Math.max(b.open, b.close);
    const bottom = Math.min(b.open, b.close);
    const lowerWick = bottom - b.low;
    const upperWick = b.high - top;
    const bd = body(b);
    if (bd <= r * 0.1) {
      out.push({ index: i, name: '도지', bullish: trend(i) < 0 });
      continue;
    }
    if (lowerWick >= bd * 2 && upperWick <= bd * 0.5) {
      if (trend(i) < 0) out.push({ index: i, name: '망치형', bullish: true });
      else if (trend(i) > 0) out.push({ index: i, name: '교수형', bullish: false });
      continue;
    }
    if (upperWick >= bd * 2 && lowerWick <= bd * 0.5) {
      if (trend(i) > 0) out.push({ index: i, name: '유성형', bullish: false });
      else if (trend(i) < 0) out.push({ index: i, name: '역망치형', bullish: true });
    }
  }
  return out;
}

// ------------------------------------------------------------------ zigzag pivots

export interface Pivot {
  index: number;
  price: number;
  high: boolean;
}

/**
 * Turning points: a high (low) that no bar within `depth` bars on either side tops (undercuts),
 * kept only when it differs from the last kept pivot by `deviation` (a fraction, e.g. 0.03),
 * and alternating high, low, high...
 */
export function zigzag(bars: readonly Bar[], depth = 10, deviation = 0.03): Pivot[] {
  const out: Pivot[] = [];
  for (let i = depth; i < bars.length - depth; i++) {
    let isHigh = true;
    let isLow = true;
    for (let j = i - depth; j <= i + depth; j++) {
      if (j === i) continue;
      if (bars[j].high > bars[i].high) isHigh = false;
      if (bars[j].low < bars[i].low) isLow = false;
    }
    for (const [ok, high, price] of [
      [isHigh, true, bars[i].high],
      [isLow, false, bars[i].low],
    ] as Array<[boolean, boolean, number]>) {
      if (!ok) continue;
      const last = out[out.length - 1];
      if (last && last.high === high) {
        // Same kind twice: keep the more extreme one.
        if (high ? price > last.price : price < last.price) out[out.length - 1] = { index: i, price, high };
        continue;
      }
      if (last && Math.abs(price - last.price) / last.price < deviation) continue;
      out.push({ index: i, price, high });
    }
  }
  return out;
}

// ------------------------------------------------------------------ auto fibonacci

export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

/** The last swing (from the second-last to the last pivot) that the auto Fibonacci measures. */
export function autoFibSwing(bars: readonly Bar[]): { from: Pivot; to: Pivot } | null {
  const piv = zigzag(bars, 10, 0.03);
  if (piv.length < 2) return null;
  return { from: piv[piv.length - 2], to: piv[piv.length - 1] };
}

// ------------------------------------------------------------------ chart patterns

export interface ChartPattern {
  name: string;
  bullish: boolean;
  /** Points to join with lines (bar index, price). */
  points: Array<[number, number]>;
  /** For triangles and wedges: the upper and lower trendlines. */
  lines?: Array<[[number, number], [number, number]]>;
}

const near = (a: number, b: number, tol: number) => Math.abs(a - b) / ((a + b) / 2) <= tol;

/** Patterns made by the last few pivots: double top/bottom, (inverse) head and shoulders, triangles and wedges. */
export function chartPatterns(bars: readonly Bar[]): ChartPattern[] {
  const piv = zigzag(bars, 5, 0.02);
  const out: ChartPattern[] = [];
  const pt = (p: Pivot): [number, number] => [p.index, p.price];
  for (let k = 4; k < piv.length; k++) {
    const [a, b, c, d, e] = piv.slice(k - 4, k + 1);
    // Head and shoulders: high, low, higher high, low, high like the first (a, c, e highs).
    if (a.high && c.high && e.high && c.price > a.price * 1.01 && c.price > e.price * 1.01 && near(a.price, e.price, 0.03) && near(b.price, d.price, 0.03)) {
      out.push({ name: '헤드앤숄더', bullish: false, points: [pt(a), pt(b), pt(c), pt(d), pt(e)], lines: [[pt(b), pt(d)]] });
      continue;
    }
    if (!a.high && !c.high && !e.high && c.price < a.price * 0.99 && c.price < e.price * 0.99 && near(a.price, e.price, 0.03) && near(b.price, d.price, 0.03)) {
      out.push({ name: '역헤드앤숄더', bullish: true, points: [pt(a), pt(b), pt(c), pt(d), pt(e)], lines: [[pt(b), pt(d)]] });
      continue;
    }
  }
  for (let k = 2; k < piv.length; k++) {
    const [a, b, c] = piv.slice(k - 2, k + 1);
    if (a.high && c.high && near(a.price, c.price, 0.015) && (a.price - b.price) / a.price > 0.03) out.push({ name: '이중 천정', bullish: false, points: [pt(a), pt(b), pt(c)] });
    if (!a.high && !c.high && near(a.price, c.price, 0.015) && (b.price - a.price) / a.price > 0.03) out.push({ name: '이중 바닥', bullish: true, points: [pt(a), pt(b), pt(c)] });
  }
  // Triangles and wedges from the last two highs and two lows.
  const highs = piv.filter((p) => p.high).slice(-2);
  const lows = piv.filter((p) => !p.high).slice(-2);
  if (highs.length === 2 && lows.length === 2) {
    const slope = (p: Pivot[]) => (p[1].price - p[0].price) / p[0].price / Math.max(1, p[1].index - p[0].index);
    const sh = slope(highs);
    const sl = slope(lows);
    const flat = 0.0004;
    const span = (highs[1].price - lows[1].price) < (highs[0].price - lows[0].price);
    let name: string | null = null;
    let bullish = true;
    if (span) {
      if (Math.abs(sh) < flat && sl > flat) name = '상승 삼각형';
      else if (Math.abs(sl) < flat && sh < -flat) ((name = '하락 삼각형'), (bullish = false));
      else if (sh < -flat && sl > flat) name = '대칭 삼각형';
      else if (sh > flat && sl > flat) ((name = '상승 쐐기형'), (bullish = false));
      else if (sh < -flat && sl < -flat) name = '하락 쐐기형';
    }
    if (name) out.push({ name, bullish, points: [], lines: [[pt(highs[0]), pt(highs[1])], [pt(lows[0]), pt(lows[1])]] });
  }
  return out;
}

// ------------------------------------------------------------------ TPO

export interface TpoProfile {
  start: number;
  /** Index of the session's first bar. */
  firstIndex: number;
  low: number;
  step: number;
  /** Letters at each row (bottom row first). */
  rows: string[];
  poc: number;
  valueLow: number;
  valueHigh: number;
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXabcdefghijklmnopqrstuvwx';

/** Rounds to 1, 2, 2.5 or 5 times a power of ten. */
function niceStep(x: number): number {
  if (!(x > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(x));
  const m = x / p;
  return (m < 1.5 ? 1 : m < 2.25 ? 2 : m < 3.75 ? 2.5 : m < 7.5 ? 5 : 10) * p;
}

/**
 * One TPO profile per session (a day in `tzOffsetMs` local time): the day in 30-minute periods
 * lettered A, B, C..., each price row listing the periods that traded there. POC is the row
 * with the most letters; the value area holds 70% of them.
 */
export function tpoProfiles(bars: readonly Bar[], barMs: number, tzOffsetMs = 9 * 3600_000, rowsPerDay = 24): TpoProfile[] {
  const day = 86_400_000;
  const period = Math.max(30 * 60_000, barMs);
  const sessions = new Map<number, number[]>();
  bars.forEach((b, i) => {
    const d = Math.floor((b.timestamp + tzOffsetMs) / day);
    if (!sessions.has(d)) sessions.set(d, []);
    sessions.get(d)!.push(i);
  });
  const out: TpoProfile[] = [];
  for (const [d, idx] of sessions) {
    const hi = Math.max(...idx.map((i) => bars[i].high));
    const lo = Math.min(...idx.map((i) => bars[i].low));
    const step = niceStep((hi - lo) / rowsPerDay);
    const low = Math.floor(lo / step) * step;
    const n = Math.max(1, Math.ceil((hi - low) / step));
    const rows: string[] = Array.from({ length: n }, () => '');
    const dayStart = d * day - tzOffsetMs;
    // Each period's high and low across its bars.
    const periods = new Map<number, { hi: number; lo: number }>();
    for (const i of idx) {
      const p = Math.floor((bars[i].timestamp - dayStart) / period);
      const cur = periods.get(p) ?? { hi: -Infinity, lo: Infinity };
      periods.set(p, { hi: Math.max(cur.hi, bars[i].high), lo: Math.min(cur.lo, bars[i].low) });
    }
    for (const [p, r] of [...periods].sort((a, b) => a[0] - b[0])) {
      const letter = LETTERS[p % LETTERS.length];
      const from = Math.max(0, Math.floor((r.lo - low) / step));
      const to = Math.min(n - 1, Math.floor((r.hi - low) / step));
      for (let k = from; k <= to; k++) rows[k] += letter;
    }
    let poc = 0;
    rows.forEach((r, k) => {
      if (r.length > rows[poc].length || (r.length === rows[poc].length && Math.abs(k - n / 2) < Math.abs(poc - n / 2))) poc = k;
    });
    const total = rows.reduce((a, r) => a + r.length, 0);
    let vl = poc;
    let vh = poc;
    let inside = rows[poc].length;
    while (inside < total * 0.7 && (vl > 0 || vh < n - 1)) {
      const above = vh < n - 1 ? rows[vh + 1].length : -1;
      const below = vl > 0 ? rows[vl - 1].length : -1;
      if (above >= below) inside += rows[++vh].length;
      else inside += rows[--vl].length;
    }
    out.push({ start: dayStart, firstIndex: idx[0], low, step, rows, poc, valueLow: vl, valueHigh: vh });
  }
  return out;
}

