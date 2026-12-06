import { registerOverlay, type Chart } from 'klinecharts';
import { CONDITION_LABELS, type AlertEngine } from './engine';
import { withName } from '../symbolNames';

/**
 * Price alerts drawn on the chart as dashed lines with a label at the left (TradingView's 얼러트
 * 라인), so it is clear which levels are watched. They are not drawings: not saved, not editable,
 * rebuilt from the alert list. Clicking the label opens the alerts panel.
 */
const GROUP = 'alert-lines';
export const LINES_KEY = 'scandle.alerts.lines';
export const ACTIVE_ONLY_KEY = 'scandle.alerts.linesActiveOnly';

export const linesShown = () => localStorage.getItem(LINES_KEY) !== '0';
export const activeOnly = () => localStorage.getItem(ACTIVE_ONLY_KEY) !== '0';

interface LineExt {
  text: string;
  color: string;
  active: boolean;
  /** The label (with a delete button) shows only after the line is clicked. */
  open: boolean;
}

let registered = false;
function register(): void {
  if (registered) return;
  registered = true;
  registerOverlay<LineExt>({
    name: 'alertLine',
    totalStep: 2,
    needDefaultPointFigure: false,
    needDefaultXAxisFigure: false,
    needDefaultYAxisFigure: true,
    createPointFigures: ({ coordinates, bounding, overlay }) => {
      const y = coordinates[0]?.y;
      if (y === undefined) return [];
      const ext = overlay.extendData;
      const color = ext?.color ?? '#f5a623';
      return [
        {
          key: 'alert-line',
          type: 'line',
          // While the label is open the line starts after it, so it does not run through the text.
          attrs: { coordinates: [{ x: ext?.open ? labelWidth(ext) + 40 : 0, y }, { x: bounding.width, y }] },
          styles: { style: 'dashed', dashedValue: [4, 4], color, size: 1 },
        },
        ...((ext?.open ? labelFigures(y, ext, color) : []) as never[]),
      ];
    },
  });
}

/** Rough width of the label (11px font, with padding). */
function labelWidth(ext: LineExt): number {
  return [...`🔔 ${ext.text}`].reduce((w, ch) => w + (/[가-힣]/.test(ch) ? 11 : ch === '🔔' ? 13 : 6.6), 0) + 10;
}

/** The label at the left and, right after it, a delete button. */
function labelFigures(y: number, ext: LineExt, color: string): unknown[] {
  const text = `🔔 ${ext.text}`;
  const width = labelWidth(ext);
  const bg = ext.active === false ? 'rgba(120,123,134,0.9)' : color;
  return [
        {
          key: 'alert-label',
          type: 'text',
          attrs: { x: 6, y, text, align: 'left', baseline: 'middle' },
          styles: { color: '#ffffff', size: 11, backgroundColor: bg, borderRadius: 3, paddingLeft: 5, paddingRight: 5, paddingTop: 3, paddingBottom: 3 },
        },
        {
          key: 'alert-del',
          type: 'text',
          attrs: { x: 6 + width + 4, y, text: '\ueb41', align: 'left', baseline: 'middle' },
          styles: { color: '#ffffff', size: 13, family: 'sc-icons', backgroundColor: bg, borderRadius: 3, paddingLeft: 4, paddingRight: 4, paddingTop: 2, paddingBottom: 2 },
        },
  ];
}

/** Keeps the chart's alert lines in step with the alert list, the symbol and the two settings. */
export function installAlertLines(opts: {
  engine: AlertEngine;
  chart: () => Chart | null;
  symbol: () => { source: string; symbol: string };
  openPanel: () => void;
}): () => void {
  register();
  let sig = '';
  let openId: string | null = null;
  let clicked = false;
  const sync = (force = false) => {
    const chart = opts.chart();
    if (!chart) return;
    const { source, symbol } = opts.symbol();
    const list = linesShown()
      ? opts.engine.list().filter((a) => a.kind === 'price' && a.level !== undefined && a.source === source && a.symbol === symbol && (a.active || !activeOnly()))
      : [];
    const present = chart.getOverlays({ groupId: GROUP }).length;
    const next = JSON.stringify([source, symbol, openId, list.map((a) => [a.id, a.level, a.active, a.condition, a.message])]);
    if (!force && next === sig && present === list.length) return;
    sig = next;
    chart.removeOverlay({ groupId: GROUP });
    for (const a of list) {
      chart.createOverlay({
        name: 'alertLine',
        groupId: GROUP,
        lock: true,
        points: [{ value: a.level, timestamp: Date.now() }],
        extendData: {
          text: `${withName(source, symbol)} ${CONDITION_LABELS[a.condition]} ${a.level}${a.message ? ` · ${a.message}` : ''}`,
          color: a.condition === 'crosses_down' ? '#f23645' : a.condition === 'crosses_up' ? '#22ab94' : '#f5a623',
          active: a.active,
          open: openId === a.id,
        },
        onClick: (e: { figure?: unknown }) => {
          clicked = true;
          const key = (e.figure as { key?: string } | undefined)?.key;
          if (key === 'alert-del') {
            openId = null;
            opts.engine.remove(a.id);
          } else if (key === 'alert-label') opts.openPanel();
          else {
            openId = openId === a.id ? null : a.id;
            sync(true);
          }
          return true;
        },
      } as never);
    }
  };
  const off = opts.engine.onChange(() => sync(true));
  // A click anywhere else on the chart closes the open label.
  const onDown = () => {
    clicked = false;
    setTimeout(() => {
      if (!clicked && openId) {
        openId = null;
        sync(true);
      }
    }, 0);
  };
  document.addEventListener('pointerup', onDown, true);
  // The symbol can change from many places, and switching symbols clears the chart's overlays.
  const timer = window.setInterval(() => sync(), 1000);
  sync(true);
  return () => {
    off();
    document.removeEventListener('pointerup', onDown, true);
    window.clearInterval(timer);
  };
}
