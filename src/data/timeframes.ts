import type { Candle } from './types';

/** Bar sizes providers serve directly. */
export type BaseTimeframeId = '1m' | '5m' | '15m' | '1h' | '4h' | '1D' | '1W' | '1M';
/** Bar sizes built from a base size by combining bars (see DERIVED). */
export type DerivedTimeframeId = '3m' | '30m' | '2h' | '3h' | '3M' | '6M' | '12M';
export type TimeframeId = BaseTimeframeId | DerivedTimeframeId;

/** Each derived size and the base bars it is made of, with how many make one. */
export const DERIVED: Readonly<Record<DerivedTimeframeId, { from: BaseTimeframeId; factor: number }>> = {
  '3m': { from: '1m', factor: 3 },
  '30m': { from: '15m', factor: 2 },
  '2h': { from: '1h', factor: 2 },
  '3h': { from: '1h', factor: 3 },
  '3M': { from: '1M', factor: 3 },
  '6M': { from: '1M', factor: 6 },
  '12M': { from: '1M', factor: 12 },
};

export interface Timeframe {
  id: TimeframeId;
  label: string;
  ms: number;
  period: { type: 'minute' | 'hour' | 'day' | 'week' | 'month'; span: number };
  /** Section in the timeframe menu. */
  group: '분' | '시간' | '날';
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const TIMEFRAMES: readonly Timeframe[] = [
  { id: '1m', label: '1분', ms: MINUTE, period: { type: 'minute', span: 1 }, group: '분' },
  { id: '3m', label: '3분', ms: 3 * MINUTE, period: { type: 'minute', span: 3 }, group: '분' },
  { id: '5m', label: '5분', ms: 5 * MINUTE, period: { type: 'minute', span: 5 }, group: '분' },
  { id: '15m', label: '15분', ms: 15 * MINUTE, period: { type: 'minute', span: 15 }, group: '분' },
  { id: '30m', label: '30분', ms: 30 * MINUTE, period: { type: 'minute', span: 30 }, group: '분' },
  { id: '1h', label: '1시', ms: HOUR, period: { type: 'hour', span: 1 }, group: '시간' },
  { id: '2h', label: '2시', ms: 2 * HOUR, period: { type: 'hour', span: 2 }, group: '시간' },
  { id: '3h', label: '3시', ms: 3 * HOUR, period: { type: 'hour', span: 3 }, group: '시간' },
  { id: '4h', label: '4시', ms: 4 * HOUR, period: { type: 'hour', span: 4 }, group: '시간' },
  { id: '1D', label: '날', ms: DAY, period: { type: 'day', span: 1 }, group: '날' },
  { id: '1W', label: '주', ms: 7 * DAY, period: { type: 'week', span: 1 }, group: '날' },
  // Calendar months vary in length; `ms` is nominal and bucketStart uses the calendar.
  { id: '1M', label: '달', ms: 30 * DAY, period: { type: 'month', span: 1 }, group: '날' },
  { id: '3M', label: '3달', ms: 91 * DAY, period: { type: 'month', span: 3 }, group: '날' },
  { id: '6M', label: '6달', ms: 182 * DAY, period: { type: 'month', span: 6 }, group: '날' },
  { id: '12M', label: '12달', ms: 365 * DAY, period: { type: 'month', span: 12 }, group: '날' },
];

const MONTHS: Partial<Record<TimeframeId, number>> = { '1M': 1, '3M': 3, '6M': 6, '12M': 12 };
export const isMonthly = (tf: TimeframeId) => MONTHS[tf] !== undefined;

export function getTimeframe(id: string): Timeframe | undefined {
  return TIMEFRAMES.find((tf) => tf.id === id);
}

export function isTimeframeId(id: unknown): id is TimeframeId {
  return typeof id === 'string' && TIMEFRAMES.some((tf) => tf.id === id);
}

/** Start of the bar containing `time`. Weekly bars start on Monday 00:00 UTC, monthly on the 1st, half-years in January and July. */
export function bucketStart(timeframe: TimeframeId, time: number): number {
  const months = MONTHS[timeframe];
  if (months) {
    // Quarters start January, April, July and October; half-years January and July.
    const d = new Date(time);
    return Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / months) * months, 1);
  }
  if (timeframe === '1W') {
    const dayStart = Math.floor(time / DAY) * DAY;
    const weekday = new Date(dayStart).getUTCDay(); // 0 = Sunday
    const daysSinceMonday = (weekday + 6) % 7;
    return dayStart - daysSinceMonday * DAY;
  }
  const ms = getTimeframe(timeframe)!.ms;
  return Math.floor(time / ms) * ms;
}

/** Number of decimals implied by an increment string such as "0.00100000" (3) or "1" (0). */
export function precisionFromIncrement(increment: string | number): number {
  const text = typeof increment === 'number' ? String(increment) : increment.trim();
  if (/e-/i.test(text)) {
    const exp = Number(text.split(/e-/i)[1]);
    return Number.isFinite(exp) ? exp : 2;
  }
  const dot = text.indexOf('.');
  if (dot === -1) return 0;
  const decimals = text.slice(dot + 1).replace(/0+$/, '');
  return decimals.length;
}

/** The timeframe with exactly this bar length, if Kandle has one. */
export function timeframeForMs(ms: number): TimeframeId | undefined {
  return TIMEFRAMES.find((tf) => tf.ms === ms)?.id;
}

/**
 * True when bars of `from` can be combined into bars of `to`: `to` is at least as long and
 * every `to` bar starts on a `from` bar boundary. Weekly bars start on Monday, which daily
 * and intraday bars line up with.
 */
export function canResample(from: TimeframeId, to: TimeframeId): boolean {
  // Calendar months line up with days and months, not with weeks or intraday spans that cross midnight UTC.
  const toMonths = MONTHS[to];
  const fromMonths = MONTHS[from];
  if (toMonths) return from === '1D' || (fromMonths !== undefined && toMonths % fromMonths === 0);
  if (fromMonths) return false;
  const a = getTimeframe(from)!.ms;
  const b = getTimeframe(to)!.ms;
  return b >= a && b % a === 0;
}

/**
 * Combines bars into longer ones: first open, highest high, lowest low, last close, summed
 * volume. Input must be sorted by time. Each output bar is stamped with its bucket start.
 */
export function resampleCandles(candles: readonly Candle[], timeframe: TimeframeId): Candle[] {
  const out: Candle[] = [];
  let cur: Candle | null = null;
  for (const c of candles) {
    const start = bucketStart(timeframe, c.time);
    if (!cur || cur.time !== start) {
      cur = { time: start, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume };
      out.push(cur);
    } else {
      if (c.high > cur.high) cur.high = c.high;
      if (c.low < cur.low) cur.low = c.low;
      cur.close = c.close;
      cur.volume += c.volume;
    }
  }
  return out;
}
