import type { Candle } from './types';

export type TimeframeId = '1m' | '5m' | '15m' | '1h' | '4h' | '1D' | '1W' | '1M' | '6M';

export interface Timeframe {
  id: TimeframeId;
  label: string;
  ms: number;
  period: { type: 'minute' | 'hour' | 'day' | 'week' | 'month'; span: number };
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const TIMEFRAMES: readonly Timeframe[] = [
  { id: '1m', label: '1분', ms: MINUTE, period: { type: 'minute', span: 1 } },
  { id: '5m', label: '5분', ms: 5 * MINUTE, period: { type: 'minute', span: 5 } },
  { id: '15m', label: '15분', ms: 15 * MINUTE, period: { type: 'minute', span: 15 } },
  { id: '1h', label: '1시', ms: HOUR, period: { type: 'hour', span: 1 } },
  { id: '4h', label: '4시', ms: 4 * HOUR, period: { type: 'hour', span: 4 } },
  { id: '1D', label: '날', ms: DAY, period: { type: 'day', span: 1 } },
  { id: '1W', label: '주', ms: 7 * DAY, period: { type: 'week', span: 1 } },
  // Calendar months vary in length; `ms` is nominal (30 and 182 days) and bucketStart uses the calendar.
  { id: '1M', label: '달', ms: 30 * DAY, period: { type: 'month', span: 1 } },
  { id: '6M', label: '6달', ms: 182 * DAY, period: { type: 'month', span: 6 } },
];

export function getTimeframe(id: string): Timeframe | undefined {
  return TIMEFRAMES.find((tf) => tf.id === id);
}

export function isTimeframeId(id: unknown): id is TimeframeId {
  return typeof id === 'string' && TIMEFRAMES.some((tf) => tf.id === id);
}

/** Start of the bar containing `time`. Weekly bars start on Monday 00:00 UTC, monthly on the 1st, half-years in January and July. */
export function bucketStart(timeframe: TimeframeId, time: number): number {
  if (timeframe === '1M' || timeframe === '6M') {
    const d = new Date(time);
    const month = timeframe === '6M' ? (d.getUTCMonth() < 6 ? 0 : 6) : d.getUTCMonth();
    return Date.UTC(d.getUTCFullYear(), month, 1);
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
  if (to === '1M') return from === '1D' || from === '1M';
  if (to === '6M') return from === '1D' || from === '1M' || from === '6M';
  if (from === '1M' || from === '6M') return false;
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
