/** Per-drawing look: colours, line, fill, extensions and label format, kept in extendData.style. */

export type LineDash = 'solid' | 'dashed' | 'dotted';
export type WaveDegree = 'plain' | 'paren' | 'circle' | 'upper' | 'lower';

export interface DrawingStyle {
  color?: string;
  width?: number;
  dash?: LineDash;
  fill?: string;
  /** 0 to 100. */
  fillOpacity?: number;
  extendLeft?: boolean;
  extendRight?: boolean;
  middle?: boolean;
  degree?: WaveDegree;
}

export interface StyleCaps {
  line: boolean;
  /** Width and dash apply (not to filled markers such as arrows). */
  stroke: boolean;
  fill: boolean;
  extend: boolean;
  middle: boolean;
  degree: boolean;
  levels: boolean;
  text: boolean;
}

const ELLIOTT = new Set(['elliottImpulse', 'elliottCorrection', 'elliottTriangle', 'elliottDoubleCombo', 'elliottTripleCombo']);
const FILLED = new Set(['fibRetracement', 'fibExtension', 'parallelStraightLine', 'rectangle', 'circle', 'headShoulders', 'polyline', 'textNote']);
const EXTENDABLE = new Set(['segment', 'parallelStraightLine', 'fibRetracement', 'fibExtension']);

export function styleCaps(name: string): StyleCaps {
  return {
    line: !['riskReward', 'longPosition', 'shortPosition', 'priceRange'].includes(name),
    stroke: !['riskReward', 'longPosition', 'shortPosition', 'priceRange', 'arrowUp', 'arrowDown', 'textNote'].includes(name),
    fill: FILLED.has(name),
    extend: EXTENDABLE.has(name),
    middle: name === 'parallelStraightLine',
    degree: ELLIOTT.has(name),
    levels: name === 'fibRetracement' || name === 'fibExtension',
    text: name === 'textNote',
  };
}

const BASE: Record<string, DrawingStyle> = {
  segment: { color: '#2962ff', width: 1, dash: 'solid' },
  parallelStraightLine: { color: '#2962ff', width: 1, dash: 'solid', fill: '#2962ff', fillOpacity: 12, middle: true },
  rectangle: { color: '#2f80ed', width: 1, dash: 'solid', fill: '#2f80ed', fillOpacity: 14 },
  circle: { color: '#ff9800', width: 1, dash: 'solid', fill: '#ff9800', fillOpacity: 12 },
  headShoulders: { color: '#26a69a', width: 2, dash: 'solid', fill: '#26a69a', fillOpacity: 14 },
  elliottImpulse: { color: '#2f80ed', width: 2, degree: 'plain' },
  elliottCorrection: { color: '#ff9800', width: 2, degree: 'plain' },
  elliottTriangle: { color: '#9c27b0', width: 2, degree: 'plain' },
  elliottDoubleCombo: { color: '#089981', width: 2, degree: 'plain' },
  elliottTripleCombo: { color: '#f23645', width: 2, degree: 'plain' },
  textNote: { color: '#ffffff', fill: '#2f80ed', fillOpacity: 100 },
  polyline: { color: '#2962ff', width: 1, dash: 'solid', fill: '#2962ff', fillOpacity: 0 },
  path: { color: '#2962ff', width: 1, dash: 'solid' },
  curve: { color: '#2962ff', width: 1, dash: 'solid' },
  brush: { color: '#2962ff', width: 2, dash: 'solid' },
  // No colour of its own: each level keeps its own colour until the user picks one for the whole drawing.
  fibRetracement: { width: 1, dash: 'solid', extendRight: true },
  fibExtension: { width: 1, dash: 'solid', extendRight: true },
  arrowUp: { color: '#22ab94' },
  arrowDown: { color: '#f23645' },
};

const KEY = (name: string) => `kandle.style.${name}`;

/** The style a new drawing of this kind starts with: the last one saved for the tool, else the built-in look. */
export function defaultStyle(name: string): DrawingStyle {
  let saved: DrawingStyle = {};
  try {
    const raw = window.localStorage.getItem(KEY(name));
    if (raw) saved = sanitizeStyle(JSON.parse(raw)) ?? {};
  } catch {
    /* storage unavailable */
  }
  return { ...(BASE[name] ?? { color: '#2962ff', width: 1, dash: 'solid' }), ...saved };
}

export function saveDefaultStyle(name: string, style: DrawingStyle): void {
  try {
    window.localStorage.setItem(KEY(name), JSON.stringify(style));
  } catch {
    /* storage unavailable */
  }
}

/** The style a drawing draws with: its own settings over the tool defaults. */
export function resolveStyle(name: string, ext: unknown): DrawingStyle {
  const own = (ext as { style?: DrawingStyle } | undefined)?.style;
  return { ...(BASE[name] ?? { color: '#2962ff', width: 1, dash: 'solid' }), ...(own ?? {}) };
}

const HEX = /^#[0-9a-f]{6}$/i;

export function sanitizeStyle(raw: unknown): DrawingStyle | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const s: DrawingStyle = {};
  if (typeof r.color === 'string' && HEX.test(r.color)) s.color = r.color;
  if (typeof r.fill === 'string' && HEX.test(r.fill)) s.fill = r.fill;
  if (typeof r.width === 'number' && r.width >= 1 && r.width <= 6) s.width = Math.round(r.width);
  if (r.dash === 'solid' || r.dash === 'dashed' || r.dash === 'dotted') s.dash = r.dash;
  if (typeof r.fillOpacity === 'number' && r.fillOpacity >= 0 && r.fillOpacity <= 100) s.fillOpacity = Math.round(r.fillOpacity);
  for (const k of ['extendLeft', 'extendRight', 'middle'] as const) if (typeof r[k] === 'boolean') s[k] = r[k] as boolean;
  if (typeof r.degree === 'string' && ['plain', 'paren', 'circle', 'upper', 'lower'].includes(r.degree)) s.degree = r.degree as WaveDegree;
  return Object.keys(s).length > 0 ? s : undefined;
}

export function rgba(hex: string, opacityPct: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.max(0, Math.min(100, opacityPct)) / 100})`;
}

/** Line styles in the chart engine's shape. */
export function lineStyles(s: DrawingStyle, fallback = '#2962ff') {
  const dash = s.dash ?? 'solid';
  return {
    color: s.color ?? fallback,
    size: s.width ?? 1,
    style: dash === 'solid' ? ('solid' as const) : ('dashed' as const),
    dashedValue: dash === 'dotted' ? [1, 3] : [6, 4],
  };
}

const CIRCLED_NUM = ['⓪', '①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨'];
const CIRCLED_UPPER: Record<string, string> = { A: 'Ⓐ', B: 'Ⓑ', C: 'Ⓒ', D: 'Ⓓ', E: 'Ⓔ', W: 'Ⓦ', X: 'Ⓧ', Y: 'Ⓨ', Z: 'Ⓩ' };
const ROMAN = ['0', 'i', 'ii', 'iii', 'iv', 'v'];

/** A wave label in the chosen degree format: 1 / (1) / ① / I / i, A / (A) / Ⓐ / A / a. */
export function formatWaveLabel(label: string, degree: WaveDegree = 'plain'): string {
  const isNum = /^\d$/.test(label);
  switch (degree) {
    case 'paren':
      return `(${label})`;
    case 'circle':
      return isNum ? (CIRCLED_NUM[Number(label)] ?? label) : (CIRCLED_UPPER[label] ?? label);
    case 'upper':
      return isNum ? (ROMAN[Number(label)] ?? label).toUpperCase() : label.toUpperCase();
    case 'lower':
      return isNum ? (ROMAN[Number(label)] ?? label) : label.toLowerCase();
    default:
      return label;
  }
}

export const WAVE_DEGREES: ReadonlyArray<{ id: WaveDegree; label: string }> = [
  { id: 'plain', label: '1 2 3 / A B C' },
  { id: 'paren', label: '(1) (2) (3) / (A) (B) (C)' },
  { id: 'circle', label: '① ② ③ / Ⓐ Ⓑ Ⓒ' },
  { id: 'upper', label: 'I II III / A B C' },
  { id: 'lower', label: 'i ii iii / a b c' },
];
