import type { DeepPartial, Styles } from 'klinecharts';

/** The chart canvas look (TradingView's Settings > Canvas), for the dark theme. */
export interface CanvasSettings {
  background: string;
  vGrid: { show: boolean; color: string; dashed: boolean };
  hGrid: { show: boolean; color: string; dashed: boolean };
  separator: string;
  crosshair: { color: string; dashed: boolean };
  axisText: { color: string; size: number };
  axisLine: string;
  up: string;
  down: string;
  /** Price scale on the left instead of the right. */
  scaleLeft: boolean;
}

/** Starts from the user's TradingView canvas (read from their layout): near-black, 6% white grid. */
export const DEFAULT_CANVAS: CanvasSettings = {
  background: '#0f0f0f',
  vGrid: { show: true, color: 'rgba(255,255,255,0.06)', dashed: false },
  hGrid: { show: true, color: 'rgba(255,255,255,0.06)', dashed: false },
  separator: '#2e2e2e',
  crosshair: { color: '#dbdbdb', dashed: true },
  axisText: { color: '#ffffff', size: 12 },
  axisLine: '#2e2e2e',
  up: '#089981',
  down: '#f23645',
  scaleLeft: false,
};

const KEY = 'scandle.canvas.v1';
const COLOR = /^(#[0-9a-f]{6}|rgba?\([\d\s.,]+\))$/i;

function color(v: unknown, fallback: string): string {
  return typeof v === 'string' && COLOR.test(v.trim()) ? v.trim() : fallback;
}

export function sanitizeCanvas(raw: unknown): CanvasSettings {
  const d = DEFAULT_CANVAS;
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
  const grid = (g: any, def: CanvasSettings['vGrid']) => ({
    show: typeof g?.show === 'boolean' ? g.show : def.show,
    color: color(g?.color, def.color),
    dashed: typeof g?.dashed === 'boolean' ? g.dashed : def.dashed,
  });
  const size = Number(r.axisText?.size);
  return {
    background: color(r.background, d.background),
    vGrid: grid(r.vGrid, d.vGrid),
    hGrid: grid(r.hGrid, d.hGrid),
    separator: color(r.separator, d.separator),
    crosshair: { color: color(r.crosshair?.color, d.crosshair.color), dashed: typeof r.crosshair?.dashed === 'boolean' ? r.crosshair.dashed : d.crosshair.dashed },
    axisText: { color: color(r.axisText?.color, d.axisText.color), size: Number.isFinite(size) && size >= 9 && size <= 18 ? size : d.axisText.size },
    axisLine: color(r.axisLine, d.axisLine),
    up: color(r.up, d.up),
    down: color(r.down, d.down),
    scaleLeft: r.scaleLeft === true,
  };
}

export function loadCanvas(): CanvasSettings {
  try {
    return sanitizeCanvas(JSON.parse(window.localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return { ...DEFAULT_CANVAS };
  }
}

/** True once the user has saved canvas settings; they then apply in the light theme too. */
export function hasSavedCanvas(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

export function saveCanvas(s: CanvasSettings): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable: lasts for this visit */
  }
}

/** Chart engine styles for the settings. */
export function canvasStyles(s: CanvasSettings): DeepPartial<Styles> {
  const dash = (on: boolean) => (on ? ('dashed' as const) : ('solid' as const));
  const line = (c: string, dashed: boolean) => ({ color: c, style: dash(dashed), dashedValue: [4, 4] });
  return {
    grid: {
      vertical: { show: s.vGrid.show, ...line(s.vGrid.color, s.vGrid.dashed) },
      horizontal: { show: s.hGrid.show, ...line(s.hGrid.color, s.hGrid.dashed) },
    },
    candle: {
      bar: {
        upColor: s.up,
        downColor: s.down,
        upBorderColor: s.up,
        downBorderColor: s.down,
        upWickColor: s.up,
        downWickColor: s.down,
      },
      priceMark: { last: { upColor: s.up, downColor: s.down } },
    },
    crosshair: {
      horizontal: { line: line(s.crosshair.color, s.crosshair.dashed) },
      vertical: { line: line(s.crosshair.color, s.crosshair.dashed) },
    },
    xAxis: { axisLine: { color: s.axisLine }, tickText: { color: s.axisText.color, size: s.axisText.size }, tickLine: { color: s.axisLine } },
    yAxis: {
      axisLine: { color: s.axisLine },
      tickText: { color: s.axisText.color, size: s.axisText.size },
      tickLine: { color: s.axisLine },
    },
    separator: { color: s.separator },
  };
}
