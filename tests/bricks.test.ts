import { describe, expect, it } from 'vitest';
import { atr, roundBox, toKagi, toLineBreak, toPnf, toRenko } from '../src/chart/bricks';

const c = (time: number, close: number, spread = 0) => ({ time, open: close, high: close + spread, low: close - spread, close, volume: 1 });

describe('brick charts', () => {
  it('renko: a brick per box, turning takes two boxes, times strictly increase', () => {
    const bars = toRenko([c(1, 100), c(2, 131), c(3, 125), c(4, 105), c(5, 95)], 10);
    // 100 → 131: bricks 110→120, 120→130 (the first virtual brick is 100–110).
    expect(bars.slice(0, 2).map((b) => [b.open, b.close])).toEqual([
      [110, 120],
      [120, 130],
    ]);
    // 125 is not a turn (needs ≤ 110); 105 turns: 120→110; 95: 110→100.
    expect(bars.slice(2).map((b) => [b.open, b.close])).toEqual([
      [120, 110],
      [110, 100],
    ]);
    for (let i = 1; i < bars.length; i++) expect(bars[i].time).toBeGreaterThan(bars[i - 1].time);
  });

  it('line break: new line past the last, turn past the last three', () => {
    const bars = toLineBreak([c(1, 10), c(2, 11), c(3, 12), c(4, 13), c(5, 12), c(6, 10.5), c(7, 9.5)]);
    // 12 and 10.5 stay inside the last three lines (10–13); 9.5 breaks below them and turns from 12.
    expect(bars.map((b) => [b.open, b.close])).toEqual([
      [10, 11],
      [11, 12],
      [12, 13],
      [12, 9.5],
    ]);
  });

  it('kagi: a run turns after the reversal amount', () => {
    const bars = toKagi([c(1, 100), c(2, 110), c(3, 120), c(4, 114), c(5, 108), c(6, 100)], 10);
    expect(bars.map((b) => [b.open, b.close])).toEqual([
      [100, 120],
      [120, 100],
    ]);
  });

  it('point & figure: columns turn after three boxes', () => {
    const bars = toPnf([c(1, 100), c(2, 150), c(3, 130), c(4, 115)], 10, 3);
    expect(bars.map((b) => [b.open, b.close])).toEqual([
      [100, 150],
      [140, 120],
    ]);
  });

  it('sizes the box from ATR, rounded', () => {
    expect(atr([c(1, 100, 5), c(2, 100, 5)])).toBe(10);
    expect(roundBox(13)).toBe(10);
    expect(roundBox(0.023)).toBe(0.025);
    expect(roundBox(270)).toBe(250);
  });
});
