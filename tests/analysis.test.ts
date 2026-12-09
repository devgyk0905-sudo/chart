import { describe, expect, it } from 'vitest';
import { autoFibSwing, candlePatterns, chartPatterns, tpoProfiles, zigzag } from '../src/chart/analysisCore';

const b = (i: number, o: number, h: number, l: number, c: number) => ({ timestamp: i * 3600_000, open: o, high: h, low: l, close: c });
/** Bars following `closes`, each with a small range around the move. */
const path = (closes: number[]) => closes.map((c, i) => b(i, closes[i - 1] ?? c, Math.max(c, closes[i - 1] ?? c) + 0.5, Math.min(c, closes[i - 1] ?? c) - 0.5, c));
const wave = (pts: number[], steps = 12) => {
  const out: number[] = [];
  for (let k = 0; k < pts.length - 1; k++) for (let s = 0; s < steps; s++) out.push(pts[k] + ((pts[k + 1] - pts[k]) * s) / steps);
  out.push(pts[pts.length - 1]);
  return out;
};

describe('automatic analysis', () => {
  it('finds a bullish engulfing after a fall and a doji', () => {
    const bars = [b(0, 110, 111, 109, 109), b(1, 109, 110, 107, 107), b(2, 107, 108, 105, 105), b(3, 105, 106, 103, 103), b(4, 103, 104, 101, 101), b(5, 101, 101.5, 99, 99.5), b(6, 99, 103, 98.5, 102.5)];
    const marks = candlePatterns(bars);
    expect(marks.some((m) => m.index === 6 && m.name === '상승 장악형' && m.bullish)).toBe(true);
    expect(candlePatterns([b(0, 10, 11, 9, 10.5), b(1, 10, 12, 8, 10.05)]).some((m) => m.name === '도지')).toBe(true);
  });

  it('zigzag alternates highs and lows; auto fib takes the last swing', () => {
    const bars = path(wave([100, 130, 110, 150, 120]));
    const piv = zigzag(bars, 5, 0.03);
    for (let i = 1; i < piv.length; i++) expect(piv[i].high).not.toBe(piv[i - 1].high);
    const swing = autoFibSwing(path(wave([100, 130, 110, 150, 120, 140], 15)));
    expect(swing).not.toBeNull();
  });

  it('sees a double top and a head and shoulders', () => {
    expect(chartPatterns(path(wave([100, 130, 115, 130.5, 105]))).some((p) => p.name === '이중 천정')).toBe(true);
    expect(chartPatterns(path(wave([100, 120, 108, 135, 108.5, 120.5, 95]))).some((p) => p.name === '헤드앤숄더')).toBe(true);
  });

  it('builds a TPO profile per day with a POC inside the value area', () => {
    const bars = Array.from({ length: 48 }, (_, i) => b(i / 2, 100, 100 + (i % 6), 99 - (i % 3), 100));
    const profiles = tpoProfiles(bars.map((x, i) => ({ ...x, timestamp: Date.UTC(2026, 0, 5) - 9 * 3600_000 + i * 1800_000 })), 1800_000);
    expect(profiles).toHaveLength(1);
    const p = profiles[0];
    expect(p.poc).toBeGreaterThanOrEqual(p.valueLow);
    expect(p.poc).toBeLessThanOrEqual(p.valueHigh);
    expect(p.rows.join('').length).toBeGreaterThan(48);
  });
});
