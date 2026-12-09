/**
 * Automatic chart analysis drawn on the price pane, each switched on in 설정 → 기능:
 * 캔들 패턴 인식, 자동 피보나치 되돌림, 오토 차트 패턴 (test) and 시간 가격 기회 (TPO).
 * The detection is plain functions over bars (tested); the bottom half draws them.
 */
import { registerIndicator, type IndicatorDrawParams } from 'klinecharts';
import { FIB_LEVELS, autoFibSwing, candlePatterns, chartPatterns, tpoProfiles, type Bar, type TpoProfile } from './analysisCore';

// ------------------------------------------------------------------ drawing

const UP = '#22ab94';
const DOWN = '#f23645';
const FIB_COLOR = '#787b86';
type Draw = IndicatorDrawParams<unknown, number, unknown>;

/** Memoized per data version (calc returns a fresh array per data change). */
function memo<T>(compute: (bars: readonly Bar[]) => T) {
  const cache = new WeakMap<object, T>();
  return (result: object, bars: readonly Bar[]): T => {
    let v = cache.get(result);
    if (v === undefined) {
      v = compute(bars);
      cache.set(result, v);
    }
    return v;
  };
}

const patternsOf = memo(candlePatterns);
const fibOf = memo(autoFibSwing);
const chartPatternsOf = memo(chartPatterns);
const tpoCache = new WeakMap<object, { barMs: number; profiles: TpoProfile[] }>();

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, above: boolean): void {
  ctx.font = '11px -apple-system, "Pretendard", sans-serif';
  const w = ctx.measureText(text).width + 8;
  const hgt = 16;
  const top = above ? y - hgt - 6 : y + 6;
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.9;
  ctx.beginPath();
  ctx.roundRect?.(x - w / 2, top, w, hgt, 3);
  if (!ctx.roundRect) ctx.rect(x - w / 2, top, w, hgt);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, top + hgt / 2);
}

function drawCandlePatterns({ ctx, chart, indicator, xAxis, yAxis }: Draw): boolean {
  const bars = chart.getDataList();
  const { from, to } = chart.getVisibleRange();
  for (const m of patternsOf(indicator.result, bars)) {
    if (m.index < from || m.index >= to) continue;
    const b = bars[m.index];
    const x = xAxis.convertToPixel(m.index);
    if (m.bullish) label(ctx, m.name, x, yAxis.convertToPixel(b.low), UP, false);
    else label(ctx, m.name, x, yAxis.convertToPixel(b.high), DOWN, true);
  }
  return false;
}

function drawAutoFib({ ctx, chart, indicator, bounding, xAxis, yAxis }: Draw): boolean {
  const bars = chart.getDataList();
  const swing = fibOf(indicator.result, bars);
  if (!swing) return false;
  const x0 = xAxis.convertToPixel(swing.from.index);
  const x1 = bounding.width;
  ctx.font = '11px -apple-system, sans-serif';
  ctx.textBaseline = 'bottom';
  ctx.textAlign = 'left';
  for (const lv of FIB_LEVELS) {
    // Measured back from the swing's end: 0 at its end, 1 at its start.
    const price = swing.to.price + (swing.from.price - swing.to.price) * lv;
    const y = yAxis.convertToPixel(price);
    ctx.strokeStyle = lv === 0.5 || lv === 0.618 ? '#e3a008' : FIB_COLOR;
    ctx.lineWidth = 1;
    ctx.setLineDash(lv === 0 || lv === 1 ? [] : [4, 3]);
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.stroke();
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fillText(`${lv} (${price.toFixed(chart.getSymbol()?.pricePrecision ?? 2)})`, Math.max(4, x0 + 4), y - 1);
  }
  ctx.setLineDash([]);
  return false;
}

function drawChartPatterns({ ctx, chart, indicator, xAxis, yAxis }: Draw): boolean {
  const bars = chart.getDataList();
  const { from, to } = chart.getVisibleRange();
  const P = (p: [number, number]) => [xAxis.convertToPixel(p[0]), yAxis.convertToPixel(p[1])] as const;
  for (const pat of chartPatternsOf(indicator.result, bars)) {
    const idx = [...pat.points.map((p) => p[0]), ...(pat.lines ?? []).flat().map((p) => p[0])];
    if (Math.max(...idx) < from || Math.min(...idx) > to) continue;
    const color = pat.bullish ? UP : DOWN;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([]);
    if (pat.points.length) {
      ctx.beginPath();
      pat.points.forEach((p, k) => {
        const [x, y] = P(p);
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
    ctx.setLineDash([5, 4]);
    for (const [a, b] of pat.lines ?? []) {
      const [ax, ay] = P(a);
      const [bx, by] = P(b);
      // Carried a little past the second point.
      const ex = bx + (bx - ax) * 0.3;
      const ey = by + (by - ay) * 0.3;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    const anchor = pat.points.length ? pat.points[Math.floor(pat.points.length / 2)] : (pat.lines![0][1] as [number, number]);
    const [lx, ly] = P(anchor);
    label(ctx, pat.name, lx, ly, color, !pat.bullish);
  }
  return false;
}

function drawTpo({ ctx, chart, indicator, bounding, xAxis, yAxis }: Draw): boolean {
  const bars = chart.getDataList();
  if (bars.length < 2) return false;
  const barMs = bars[bars.length - 1].timestamp - bars[bars.length - 2].timestamp;
  if (barMs > 3600_000) return false; // a day of letters needs bars of an hour or less
  let hit = tpoCache.get(indicator.result);
  if (!hit || hit.barMs !== barMs) {
    hit = { barMs, profiles: tpoProfiles(bars, barMs) };
    tpoCache.set(indicator.result, hit);
  }
  const { from, to } = chart.getVisibleRange();
  ctx.font = '10px ui-monospace, Menlo, monospace';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const cw = 7;
  for (const p of hit.profiles) {
    const next = hit.profiles.find((q) => q.firstIndex > p.firstIndex);
    const lastIndex = (next?.firstIndex ?? bars.length) - 1;
    if (lastIndex < from || p.firstIndex > to) continue;
    const x0 = xAxis.convertToPixel(p.firstIndex);
    const maxW = Math.max(cw, xAxis.convertToPixel(lastIndex) - x0);
    const rowH = Math.abs(yAxis.convertToPixel(p.low) - yAxis.convertToPixel(p.low + p.step));
    p.rows.forEach((letters, k) => {
      if (!letters) return;
      const y = yAxis.convertToPixel(p.low + (k + 0.5) * p.step);
      if (y < 0 || y > bounding.height) return;
      const inVa = k >= p.valueLow && k <= p.valueHigh;
      const text = letters.slice(0, Math.floor(maxW / cw));
      if (rowH >= 9) {
        ctx.fillStyle = k === p.poc ? '#e3a008' : inVa ? 'rgba(47,128,237,0.85)' : 'rgba(138,146,158,0.7)';
        ctx.fillText(text, x0, y);
      } else {
        // Rows too thin for letters: a bar per row instead.
        ctx.fillStyle = k === p.poc ? 'rgba(227,160,8,0.7)' : inVa ? 'rgba(47,128,237,0.35)' : 'rgba(138,146,158,0.25)';
        ctx.fillRect(x0, y - Math.max(1, rowH) / 2, text.length * cw * 0.6, Math.max(1, rowH - 1));
      }
    });
  }
  return false;
}

export const ANALYSIS_INDICATORS = {
  candlePatterns: 'SC_CANDLE_PATTERNS',
  autoFib: 'SC_AUTO_FIB',
  autoPatterns: 'SC_AUTO_PATTERNS',
  tpo: 'SC_TPO',
} as const;

let registered = false;
/** Registers the four drawings as indicators on the price pane (no lines, no legend values). */
export function registerAnalysisIndicators(): void {
  if (registered) return;
  registered = true;
  const make = (name: string, shortName: string, draw: (p: Draw) => boolean) =>
    registerIndicator<unknown, number>({
      name,
      shortName,
      series: 'price',
      calcParams: [],
      figures: [],
      calc: () => [],
      draw,
      createTooltipDataSource: () => ({ name: shortName, calcParamsText: '', features: [], legends: [] }),
    });
  make(ANALYSIS_INDICATORS.candlePatterns, '캔들 패턴', drawCandlePatterns);
  make(ANALYSIS_INDICATORS.autoFib, '자동 피보나치', drawAutoFib);
  make(ANALYSIS_INDICATORS.autoPatterns, '차트 패턴 (테스트)', drawChartPatterns);
  make(ANALYSIS_INDICATORS.tpo, 'TPO', drawTpo);
}
