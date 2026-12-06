import type { Candle } from './types';

/** Bar sizes providers serve directly. */
export type BaseTimeframeId = '1m' | '5m' | '15m' | '1h' | '4h' | '1D' | '1W' | '1M';
/** Bar sizes built from a base size by combining bars (see DERIVED). */
export type DerivedTimeframeId = '3m' | '30m' | '45m' | '2h' | '3h' | '6h' | '8h' | '12h' | '3M' | '6M' | '12M';
export type TimeframeId = BaseTimeframeId | DerivedTimeframeId;

/** Each derived size and the base bars it is made of, with how many make one. */
export const DERIVED: Record<DerivedTimeframeId, { from: BaseTimeframeId; factor: number }> = {
  '3m': { from: '1m', factor: 3 },
  '30m': { from: '15m', factor: 2 },
  '45m': { from: '15m', factor: 3 },
  '2h': { from: '1h', factor: 2 },
  '3h': { from: '1h', factor: 3 },
  '6h': { from: '1h', factor: 6 },
  '8h': { from: '4h', factor: 2 },
  '12h': { from: '4h', factor: 3 },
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
  /** Added by the user (커스텀 인터벌). */
  custom?: boolean;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const TIMEFRAMES: Timeframe[] = [
  { id: '1m', label: '1분', ms: MINUTE, period: { type: 'minute', span: 1 }, group: '분' },
  { id: '3m', label: '3분', ms: 3 * MINUTE, period: { type: 'minute', span: 3 }, group: '분' },
  { id: '5m', label: '5분', ms: 5 * MINUTE, period: { type: 'minute', span: 5 }, group: '분' },
  { id: '15m', label: '15분', ms: 15 * MINUTE, period: { type: 'minute', span: 15 }, group: '분' },
  { id: '30m', label: '30분', ms: 30 * MINUTE, period: { type: 'minute', span: 30 }, group: '분' },
  { id: '45m', label: '45분', ms: 45 * MINUTE, period: { type: 'minute', span: 45 }, group: '분' },
  { id: '1h', label: '1시', ms: HOUR, period: { type: 'hour', span: 1 }, group: '시간' },
  { id: '2h', label: '2시', ms: 2 * HOUR, period: { type: 'hour', span: 2 }, group: '시간' },
  { id: '3h', label: '3시', ms: 3 * HOUR, period: { type: 'hour', span: 3 }, group: '시간' },
  { id: '4h', label: '4시', ms: 4 * HOUR, period: { type: 'hour', span: 4 }, group: '시간' },
  { id: '6h', label: '6시', ms: 6 * HOUR, period: { type: 'hour', span: 6 }, group: '시간' },
  { id: '8h', label: '8시', ms: 8 * HOUR, period: { type: 'hour', span: 8 }, group: '시간' },
  { id: '12h', label: '12시', ms: 12 * HOUR, period: { type: 'hour', span: 12 }, group: '시간' },
  { id: '1D', label: '날', ms: DAY, period: { type: 'day', span: 1 }, group: '날' },
  { id: '1W', label: '주', ms: 7 * DAY, period: { type: 'week', span: 1 }, group: '날' },
  // Calendar months vary in length; `ms` is nominal and bucketStart uses the calendar.
  { id: '1M', label: '달', ms: 30 * DAY, period: { type: 'month', span: 1 }, group: '날' },
  { id: '3M', label: '3달', ms: 91 * DAY, period: { type: 'month', span: 3 }, group: '날' },
  { id: '6M', label: '6달', ms: 182 * DAY, period: { type: 'month', span: 6 }, group: '날' },
  { id: '12M', label: '12달', ms: 365 * DAY, period: { type: 'month', span: 12 }, group: '날' },
];

const MONTHS: Partial<Record<TimeframeId, number>> = { '1M': 1, '3M': 3, '6M': 6, '12M': 12 };
/** Multi-week bars (custom), counted in weeks from a Monday. */
const WEEKS: Partial<Record<TimeframeId, number>> = { '1W': 1 };

// ---------------------------------------------------------------- custom intervals
// Bar sizes the user adds (TradingView's 커스텀 인터벌), built like the derived sizes above from
// the longest base size that divides them. Kept in storage and registered when the app loads.
export type CustomUnit = 'm' | 'h' | 'D' | 'W' | 'M';
export const CUSTOM_UNITS: ReadonlyArray<[CustomUnit, string]> = [['m', '분'], ['h', '시'], ['D', '날'], ['W', '주'], ['M', '달']];
const CUSTOM_KEY = 'kandle.tf.custom';
const UNIT_MIN: Record<'m' | 'h' | 'D', number> = { m: 1, h: 60, D: 1440 };

/** Builds the bar size `n` `unit` (not yet registered), or explains why it cannot be made. */
export function customTimeframe(unit: CustomUnit, n: number): { tf: Timeframe; from: BaseTimeframeId; factor: number } | string {
  if (!Number.isInteger(n) || n < 1) return '1 이상의 정수를 넣어 주세요.';
  const limits: Record<CustomUnit, number> = { m: 1440, h: 168, D: 365, W: 52, M: 24 };
  if (n > limits[unit]) return `${CUSTOM_UNITS.find((u) => u[0] === unit)![1]} 단위는 ${limits[unit]}까지 넣을 수 있습니다.`;
  const id = `${n}${unit}` as TimeframeId;
  const label = `${n}${CUSTOM_UNITS.find((u) => u[0] === unit)![1]}`;
  if (unit === 'M') {
    return { tf: { id, label, ms: n * 30 * DAY, period: { type: 'month', span: n }, group: '날', custom: true }, from: '1M', factor: n };
  }
  if (unit === 'W') {
    return { tf: { id, label, ms: n * 7 * DAY, period: { type: 'week', span: n }, group: '날', custom: true }, from: '1W', factor: n };
  }
  const minutes = n * UNIT_MIN[unit];
  const bases: Array<[BaseTimeframeId, number]> = [['1D', 1440], ['4h', 240], ['1h', 60], ['15m', 15], ['5m', 5], ['1m', 1]];
  const [from, size] = bases.find(([, m]) => minutes % m === 0 && minutes >= m)!;
  const type = unit === 'm' ? 'minute' : unit === 'h' ? 'hour' : 'day';
  const group = unit === 'm' ? '분' : unit === 'h' ? '시간' : '날';
  return { tf: { id, label, ms: minutes * MINUTE, period: { type, span: n }, group, custom: true }, from, factor: minutes / size };
}

function register(made: { tf: Timeframe; from: BaseTimeframeId; factor: number }): void {
  if (TIMEFRAMES.some((t) => t.id === made.tf.id)) return;
  TIMEFRAMES.push(made.tf);
  TIMEFRAMES.sort((a, b) => a.ms - b.ms);
  if (made.factor > 1) (DERIVED as Record<string, { from: BaseTimeframeId; factor: number }>)[made.tf.id] = { from: made.from, factor: made.factor };
  if (made.tf.period.type === 'month') MONTHS[made.tf.id] = made.tf.period.span;
  if (made.tf.period.type === 'week') WEEKS[made.tf.id] = made.tf.period.span;
}

export function customTimeframeIds(): string[] {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(CUSTOM_KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function parseId(id: string): [CustomUnit, number] | null {
  const m = /^(\d+)(m|h|D|W|M)$/.exec(id);
  return m ? [m[2] as CustomUnit, Number(m[1])] : null;
}

/** Adds a custom bar size and keeps it. Returns its id, or the reason it cannot be added. */
export function addCustomTimeframe(unit: CustomUnit, n: number): { id: TimeframeId } | { error: string } {
  const made = customTimeframe(unit, n);
  if (typeof made === 'string') return { error: made };
  if (TIMEFRAMES.some((t) => t.id === made.tf.id)) return { id: made.tf.id };
  register(made);
  try {
    globalThis.localStorage?.setItem(CUSTOM_KEY, JSON.stringify([...customTimeframeIds(), made.tf.id]));
  } catch {
    /* storage blocked */
  }
  return { id: made.tf.id };
}

/** Removes a custom bar size (from the list; it disappears on the next load). */
export function removeCustomTimeframe(id: string): void {
  try {
    globalThis.localStorage?.setItem(CUSTOM_KEY, JSON.stringify(customTimeframeIds().filter((x) => x !== id)));
  } catch {
    /* storage blocked */
  }
  const at = TIMEFRAMES.findIndex((t) => t.id === id && t.custom);
  if (at >= 0) TIMEFRAMES.splice(at, 1);
}

for (const id of customTimeframeIds()) {
  const p = parseId(id);
  const made = p ? customTimeframe(p[0], p[1]) : null;
  if (made && typeof made !== 'string') register(made);
}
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
  const weeks = WEEKS[timeframe];
  if (weeks) {
    // Counted from Monday 5 January 1970, so every bar starts on a Monday.
    const monday0 = 4 * DAY;
    const span = weeks * 7 * DAY;
    return Math.floor((time - monday0) / span) * span + monday0;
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
