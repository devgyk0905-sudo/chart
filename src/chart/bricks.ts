/**
 * Chart types that are not drawn per time bar: 렌코, 라인 브레이크, 카기 and 포인트 & 피겨.
 * Each turns the real bars into its own bars (bricks, lines or columns) by price movement, so
 * the chart shows those bars and indicators read them, as on TradingView. A bar's time is the
 * real bar it finished in, nudged by a millisecond when one real bar finishes several.
 *
 * Sizes are TradingView's defaults: the box (렌코, P&F) and the reversal (카기) are ATR(14) of
 * the real bars, line break uses 3 lines, and P&F reverses after 3 boxes.
 */
import type { Candle, DataSource, FetchCandlesOptions, SubscribeOptions } from '../data/types';
import type { TimeframeId } from '../data/timeframes';

export type BrickType = 'renko' | 'line_break' | 'kagi' | 'pnf';

/** Average true range over the last `n` bars (simple average). */
export function atr(bars: readonly Candle[], n = 14): number {
  if (bars.length < 2) return bars[0] ? bars[0].high - bars[0].low : 0;
  const trs: number[] = [];
  for (let i = 1; i < bars.length; i++) {
    const b = bars[i];
    const pc = bars[i - 1].close;
    trs.push(Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc)));
  }
  const last = trs.slice(-n);
  return last.reduce((a, b) => a + b, 0) / last.length;
}

/** A nice round box size near `x` (1, 2, 2.5 or 5 times a power of ten). */
export function roundBox(x: number): number {
  if (!(x > 0) || !Number.isFinite(x)) return 1;
  const p = 10 ** Math.floor(Math.log10(x));
  const m = x / p;
  const step = m < 1.5 ? 1 : m < 2.25 ? 2 : m < 3.75 ? 2.5 : m < 7.5 ? 5 : 10;
  return step * p;
}

class Out {
  bars: Candle[] = [];
  private lastTime = -Infinity;
  push(time: number, open: number, close: number, volume: number, high = Math.max(open, close), low = Math.min(open, close)): void {
    const t = Math.max(time, this.lastTime + 1);
    this.lastTime = t;
    this.bars.push({ time: t, open, high, low, close, volume });
  }
}

/** 렌코: a brick each time the close moves one box past the last brick; turning needs two boxes. */
export function toRenko(raw: readonly Candle[], box: number): Candle[] {
  const out = new Out();
  if (!raw.length || !(box > 0)) return out.bars;
  // Bricks sit on a grid of the box size; the first (virtual) brick holds the first close.
  let bottom = Math.floor(raw[0].close / box) * box;
  let top = bottom + box;
  let vol = 0;
  for (const b of raw) {
    vol += b.volume;
    // One box past the last brick's top makes an up brick, past its bottom a down brick, so
    // turning takes two boxes from the last brick's far end.
    while (b.close >= top + box) {
      out.push(b.time, top, top + box, vol);
      vol = 0;
      bottom = top;
      top += box;
    }
    while (b.close <= bottom - box) {
      out.push(b.time, bottom, bottom - box, vol);
      vol = 0;
      top = bottom;
      bottom -= box;
    }
  }
  return out.bars;
}

/** 라인 브레이크: a new line when the close goes past the last line; turning needs it past the last `n` lines. */
export function toLineBreak(raw: readonly Candle[], n = 3): Candle[] {
  const out = new Out();
  if (!raw.length) return out.bars;
  let vol = 0;
  let prevClose = raw[0].open;
  for (const b of raw) {
    vol += b.volume;
    const lines = out.bars;
    if (!lines.length) {
      if (b.close !== prevClose) {
        out.push(b.time, prevClose, b.close, vol);
        vol = 0;
      }
      continue;
    }
    const last = lines[lines.length - 1];
    const up = last.close > last.open;
    const recent = lines.slice(-n);
    const hi = Math.max(...recent.map((l) => l.high));
    const lo = Math.min(...recent.map((l) => l.low));
    if (up ? b.close > last.close : b.close < last.close) {
      out.push(b.time, last.close, b.close, vol);
      vol = 0;
    } else if (up ? b.close < lo : b.close > hi) {
      out.push(b.time, last.open, b.close, vol);
      vol = 0;
    }
    prevClose = b.close;
  }
  return out.bars;
}

/**
 * 카기: the line runs with the close and turns once the close comes back `rev` from its
 * extreme. Each run is one bar (open where it started, close where it ended); the last run
 * keeps growing with new closes.
 */
export function toKagi(raw: readonly Candle[], rev: number): Candle[] {
  const out = new Out();
  if (!raw.length || !(rev > 0)) return out.bars;
  let start = raw[0].close;
  let end = start;
  let dir = 0;
  let vol = 0;
  let time = raw[0].time;
  const runs: Array<{ time: number; open: number; close: number; vol: number }> = [];
  for (const b of raw) {
    vol += b.volume;
    const c = b.close;
    if (dir === 0) {
      if (Math.abs(c - start) >= rev) {
        dir = c > start ? 1 : -1;
        end = c;
        time = b.time;
      }
      continue;
    }
    if (dir > 0 ? c > end : c < end) {
      end = c;
      time = b.time;
    } else if (dir > 0 ? end - c >= rev : c - end >= rev) {
      runs.push({ time, open: start, close: end, vol });
      vol = 0;
      start = end;
      end = c;
      dir = -dir;
      time = b.time;
    }
  }
  if (dir !== 0) runs.push({ time, open: start, close: end, vol });
  for (const r of runs) out.push(r.time, r.open, r.close, r.vol);
  return out.bars;
}

/**
 * 포인트 & 피겨: columns of X (rising) and O (falling) boxes on a grid of `box`; a column turns
 * after `reversal` boxes the other way. Each column is one bar from its first to its last box.
 */
export function toPnf(raw: readonly Candle[], box: number, reversal = 3): Candle[] {
  const out = new Out();
  if (!raw.length || !(box > 0)) return out.bars;
  const cols: Array<{ time: number; from: number; to: number; vol: number }> = [];
  let dir = 0;
  let from = Math.floor(raw[0].close / box) * box;
  let to = from;
  let vol = 0;
  let time = raw[0].time;
  for (const b of raw) {
    vol += b.volume;
    const hi = Math.floor(b.high / box) * box;
    const lo = Math.ceil(b.low / box) * box;
    if (dir >= 0 && hi > to) {
      if (dir === 0 && hi - from < box) continue;
      to = hi;
      dir = 1;
      time = b.time;
    } else if (dir <= 0 && lo < to) {
      if (dir === 0 && from - lo < box) continue;
      to = lo;
      dir = -1;
      time = b.time;
    } else if (dir > 0 && to - lo >= reversal * box) {
      cols.push({ time, from, to, vol });
      vol = 0;
      from = to - box;
      to = lo;
      dir = -1;
      time = b.time;
    } else if (dir < 0 && hi - to >= reversal * box) {
      cols.push({ time, from, to, vol });
      vol = 0;
      from = to + box;
      to = hi;
      dir = 1;
      time = b.time;
    }
  }
  if (dir !== 0) cols.push({ time, from, to, vol });
  for (const c of cols) out.push(c.time, c.from, c.to, c.vol);
  return out.bars;
}

/** The bars of `type` for `raw`, with the size worked out once per load. */
export function brickBars(type: BrickType, raw: readonly Candle[], size: number): Candle[] {
  switch (type) {
    case 'renko':
      return toRenko(raw, size);
    case 'line_break':
      return toLineBreak(raw);
    case 'kagi':
      return toKagi(raw, size);
    case 'pnf':
      return toPnf(raw, size);
  }
}

/** How many real bars a brick chart is built from. */
const RAW_BARS = 1000;

/**
 * A source that serves `type` bars made from another source's bars. It loads one page of real
 * bars (no older history: bricks depend on everything before them), and rebuilds on each live
 * update, sending the bars that changed.
 */
export function withBricks(source: DataSource, type: BrickType): DataSource {
  const state = new Map<string, { raw: Candle[]; size: number }>();
  const key = (symbol: string, tf: TimeframeId) => `${symbol}|${tf}`;
  return {
    ...source,
    id: source.id,
    name: source.name,
    timeframes: source.timeframes,
    timeframesFor: source.timeframesFor?.bind(source),
    listSymbols: () => source.listSymbols(),
    search: source.search?.bind(source),
    getSymbol: (s) => source.getSymbol(s),
    async fetchCandles(symbol: string, timeframe: TimeframeId, options?: FetchCandlesOptions): Promise<Candle[]> {
      if (options?.before !== undefined) return [];
      const raw = await source.fetchCandles(symbol, timeframe, { limit: RAW_BARS });
      const size = type === 'line_break' ? 0 : roundBox(atr(raw, 14));
      state.set(key(symbol, timeframe), { raw: raw.slice(), size });
      return brickBars(type, raw, size);
    },
    subscribe(symbol: string, timeframe: TimeframeId, onCandle: (c: Candle) => void, options?: SubscribeOptions): () => void {
      const st = state.get(key(symbol, timeframe));
      let shown = st ? brickBars(type, st.raw, st.size) : [];
      return source.subscribe(
        symbol,
        timeframe,
        (c) => {
          const s = state.get(key(symbol, timeframe));
          if (!s) return;
          const last = s.raw[s.raw.length - 1];
          if (last && c.time === last.time) s.raw[s.raw.length - 1] = c;
          else if (!last || c.time > last.time) s.raw.push(c);
          else return;
          const next = brickBars(type, s.raw, s.size);
          // Send the bars from the first one that differs (usually just the last, or a new one).
          let i = 0;
          while (i < shown.length && i < next.length && shown[i].time === next[i].time && shown[i].close === next[i].close && shown[i].open === next[i].open) i++;
          for (let j = i; j < next.length; j++) onCandle(next[j]);
          shown = next;
        },
        { ...options, seed: undefined },
      );
    },
  };
}

const wrapped = new Map<string, DataSource>();
/** The source to load from for a chart type: the source itself, or its brick bars. */
export function sourceForType(source: DataSource, type: string): DataSource {
  if (type !== 'renko' && type !== 'line_break' && type !== 'kagi' && type !== 'pnf') return source;
  const k = `${source.id}|${type}`;
  let w = wrapped.get(k);
  if (!w) {
    w = withBricks(source, type);
    wrapped.set(k, w);
  }
  return w;
}
