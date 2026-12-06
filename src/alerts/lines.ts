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
          type: 'line',
          attrs: { coordinates: [{ x: 0, y }, { x: bounding.width, y }] },
          styles: { style: 'dashed', dashedValue: [4, 4], color, size: 1 },
          ignoreEvent: true,
        },
        {
          key: 'alert-label',
          type: 'text',
          attrs: { x: 6, y, text: `🔔 ${ext?.text ?? ''}`, align: 'left', baseline: 'middle' },
          styles: {
            color: '#ffffff',
            size: 11,
            backgroundColor: ext?.active === false ? 'rgba(120,123,134,0.85)' : color,
            borderRadius: 3,
            paddingLeft: 5,
            paddingRight: 5,
            paddingTop: 2,
            paddingBottom: 2,
          },
        },
      ];
    },
  });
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
  const sync = (force = false) => {
    const chart = opts.chart();
    if (!chart) return;
    const { source, symbol } = opts.symbol();
    const list = linesShown()
      ? opts.engine.list().filter((a) => a.kind === 'price' && a.level !== undefined && a.source === source && a.symbol === symbol && (a.active || !activeOnly()))
      : [];
    const present = chart.getOverlays({ groupId: GROUP }).length;
    const next = JSON.stringify([source, symbol, list.map((a) => [a.id, a.level, a.active, a.condition, a.message])]);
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
        },
        onClick: (e: { figure?: unknown }) => {
          if ((e.figure as { key?: string } | undefined)?.key === 'alert-label') opts.openPanel();
          return true;
        },
      } as never);
    }
  };
  const off = opts.engine.onChange(() => sync(true));
  // The symbol can change from many places, and switching symbols clears the chart's overlays.
  const timer = window.setInterval(() => sync(), 1000);
  sync(true);
  return () => {
    off();
    window.clearInterval(timer);
  };
}
