/**
 * line.new and friends: lines a script draws between two points (bar index or bar time, price),
 * like TradingView's line drawings. They live on the runtime and are drawn by render.ts. A script
 * that draws lines is rerun from the first bar on each update, so no line is drawn twice.
 */
import { CONSTANTS, BuiltinError, fn, num } from './registry';
import { Color, isNa } from '../values';
import type { Runtime } from '../runtime';

export interface ScriptLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  xloc: 'bar_index' | 'bar_time';
  extend: 'none' | 'left' | 'right' | 'both';
  color: string;
  style: 'solid' | 'dashed' | 'dotted';
  width: number;
  deleted: boolean;
}

for (const x of ['bar_index', 'bar_time']) CONSTANTS.set(`xloc.${x}`, x);
for (const e of ['none', 'left', 'right', 'both']) CONSTANTS.set(`extend.${e}`, e);
for (const s of ['solid', 'dashed', 'dotted', 'arrow_left', 'arrow_right', 'arrow_both']) CONSTANTS.set(`line.style_${s}`, s);

const lines = (rt: Runtime): ScriptLine[] => rt.drawLines;

/** Returns the line for an id, or null for na or a deleted line. */
function lineOf(rt: Runtime, id: unknown): ScriptLine | null {
  if (isNa(id)) return null;
  const l = lines(rt)[num(id)];
  return l && !l.deleted ? l : null;
}

const cssOf = (c: unknown, fallback: string) => (c instanceof Color ? c.css() : typeof c === 'string' ? c : fallback);

fn(
  'line.new',
  ['x1', 'y1', 'x2', 'y2', 'xloc', 'extend', 'color', 'style', 'width', 'force_overlay'],
  4,
  ([x1, y1, x2, y2, xloc, extend, color, style, width], _s, rt) => {
    if ([x1, y1, x2, y2].some((v) => typeof v !== 'number' || Number.isNaN(v))) throw new BuiltinError('line.new() needs numbers for x1, y1, x2 and y2');
    const st = String(style ?? 'solid');
    const l: ScriptLine = {
      x1: x1 as number,
      y1: y1 as number,
      x2: x2 as number,
      y2: y2 as number,
      xloc: xloc === 'bar_time' ? 'bar_time' : 'bar_index',
      extend: extend === 'left' || extend === 'right' || extend === 'both' ? extend : 'none',
      color: cssOf(color, '#2962ff'),
      style: st.includes('dash') ? 'dashed' : st.includes('dot') ? 'dotted' : 'solid',
      width: Math.max(1, Math.min(10, Math.round(num(width ?? 1)) || 1)),
      deleted: false,
    };
    const all = lines(rt);
    all.push(l);
    // Like TradingView, only the newest max_lines_count lines stay.
    let alive = 0;
    for (let i = all.length - 1; i >= 0; i--) {
      if (all[i].deleted) continue;
      alive++;
      if (alive > rt.maxLines) all[i].deleted = true;
    }
    return all.length - 1;
  },
  { mutates: true },
);

fn('line.delete', ['id'], 1, ([id], _s, rt) => {
  const l = lineOf(rt, id);
  if (l) l.deleted = true;
  return null;
}, { mutates: true });

const setter = (name: string, params: string[], apply: (l: ScriptLine, a: unknown[]) => void) =>
  fn(`line.${name}`, ['id', ...params], 1 + params.length, ([id, ...rest], _s, rt) => {
    const l = lineOf(rt, id);
    if (l) apply(l, rest);
    return null;
  }, { mutates: true });

setter('set_x1', ['x'], (l, [x]) => (l.x1 = num(x)));
setter('set_y1', ['y'], (l, [y]) => (l.y1 = num(y)));
setter('set_x2', ['x'], (l, [x]) => (l.x2 = num(x)));
setter('set_y2', ['y'], (l, [y]) => (l.y2 = num(y)));
setter('set_xy1', ['x', 'y'], (l, [x, y]) => {
  l.x1 = num(x);
  l.y1 = num(y);
});
setter('set_xy2', ['x', 'y'], (l, [x, y]) => {
  l.x2 = num(x);
  l.y2 = num(y);
});
setter('set_color', ['color'], (l, [c]) => (l.color = cssOf(c, l.color)));
setter('set_width', ['width'], (l, [w]) => (l.width = Math.max(1, Math.round(num(w)) || 1)));
setter('set_extend', ['extend'], (l, [e]) => (l.extend = e === 'left' || e === 'right' || e === 'both' ? e : 'none'));

fn('line.get_x1', ['id'], 1, ([id], _s, rt) => lineOf(rt, id)?.x1 ?? NaN);
fn('line.get_y1', ['id'], 1, ([id], _s, rt) => lineOf(rt, id)?.y1 ?? NaN);
fn('line.get_x2', ['id'], 1, ([id], _s, rt) => lineOf(rt, id)?.x2 ?? NaN);
fn('line.get_y2', ['id'], 1, ([id], _s, rt) => lineOf(rt, id)?.y2 ?? NaN);
