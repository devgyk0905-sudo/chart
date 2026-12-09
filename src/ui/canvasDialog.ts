import { FEATURE_FLAGS, isOn as isFeatureOn, setFlag as setFeature } from '../features/flags';
import { DEFAULT_DRAG_SPEED, loadDragSpeed, saveDragSpeed } from '../chart/dragSpeed';
import { DEFAULT_CANVAS, type CanvasSettings } from '../chart/canvasSettings';
import type { PriceScale } from '../chart/chartStyle';
import { h } from './dom';
import { createModal } from './modal';

export interface ChartSettingsResult {
  canvas: CanvasSettings;
  scale: PriceScale;
}

/** "#rrggbb" or "rgba(r,g,b,a)" into a hex colour and an opacity in percent. */
function split(c: string): { hex: string; alpha: number } {
  const m = /rgba?\((\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\)/i.exec(c);
  if (m) {
    const hex = '#' + [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('');
    return { hex, alpha: Math.round((m[4] === undefined ? 1 : Number(m[4])) * 100) };
  }
  return { hex: /^#[0-9a-f]{6}$/i.test(c) ? c : '#ffffff', alpha: 100 };
}

function join(hex: string, alpha: number): string {
  if (alpha >= 100) return hex;
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${(alpha / 100).toFixed(2)})`;
}

function check(label: string, value: boolean, onChange: (v: boolean) => void): HTMLElement {
  const input = h('input', { type: 'checkbox', checked: value }) as HTMLInputElement;
  input.addEventListener('change', () => onChange(input.checked));
  return h('label', { class: 'se-check cs-label' }, input, h('span', {}, label));
}

/** A colour well, with an opacity slider when `withAlpha` (grid lines are faint white). */
function colorInput(value: string, onChange: (v: string) => void, withAlpha = false): HTMLElement {
  const { hex, alpha } = split(value);
  let a = alpha;
  const input = h('input', { type: 'color', class: 'se-color', value: hex }) as HTMLInputElement;
  const parts: HTMLElement[] = [input];
  if (withAlpha) {
    const range = h('input', { type: 'range', min: 0, max: 100, step: 1, value: String(alpha), class: 'cs-alpha', title: '진하기' }) as HTMLInputElement;
    const out = h('span', { class: 'se-range-val' }, `${alpha}%`);
    range.addEventListener('input', () => {
      a = Number(range.value);
      out.textContent = `${a}%`;
      onChange(join(input.value, a));
    });
    parts.push(range, out);
  }
  input.addEventListener('input', () => onChange(join(input.value, a)));
  return h('span', { class: 'cs-color' }, ...parts);
}

function lineSelect(dashed: boolean, onChange: (dashed: boolean) => void): HTMLElement {
  const sel = h('select', { class: 'text-input cs-select' }, h('option', { value: 'solid', selected: !dashed }, '실선'), h('option', { value: 'dashed', selected: dashed }, '파선')) as HTMLSelectElement;
  sel.addEventListener('change', () => onChange(sel.value === 'dashed'));
  return sel;
}

const row = (label: string | HTMLElement, ...controls: HTMLElement[]) =>
  h('div', { class: 'se-row cs-row' }, typeof label === 'string' ? h('span', { class: 'cs-label' }, label) : label, h('div', { class: 'cs-controls' }, ...controls));

/** TradingView-style chart settings: the Canvas tab (colours, grid, crosshair, axes) and the Scale tab. */
export function openChartSettings(current: CanvasSettings, scale: PriceScale): Promise<ChartSettingsResult | null> {
  let s: CanvasSettings = structuredClone(current);
  let sc = scale;
  let speed = loadDragSpeed();
  return new Promise((resolve) => {
    let settled = false;
    const finish = (r: ChartSettingsResult | null) => {
      if (settled) return;
      settled = true;
      if (r) saveDragSpeed(speed);
      modal.close();
      modal.root.remove();
      resolve(r);
    };
    const modal = createModal('차트 설정', { className: 'cs-modal', onClose: () => finish(null) });
    const panel = h('div', { class: 'cs-panel' });

    const canvasTab = (): HTMLElement[] => [
      h('div', { class: 'cs-sec' }, '차트 기본 스타일'),
      row('배경', colorInput(s.background, (v) => (s.background = v))),
      row(
        check('수직 그리드 선', s.vGrid.show, (v) => (s.vGrid.show = v)),
        colorInput(s.vGrid.color, (v) => (s.vGrid.color = v), true),
        lineSelect(s.vGrid.dashed, (v) => (s.vGrid.dashed = v)),
      ),
      row(
        check('수평 그리드 선', s.hGrid.show, (v) => (s.hGrid.show = v)),
        colorInput(s.hGrid.color, (v) => (s.hGrid.color = v), true),
        lineSelect(s.hGrid.dashed, (v) => (s.hGrid.dashed = v)),
      ),
      row('페인 나누개', colorInput(s.separator, (v) => (s.separator = v))),
      row('십자선', colorInput(s.crosshair.color, (v) => (s.crosshair.color = v)), lineSelect(s.crosshair.dashed, (v) => (s.crosshair.dashed = v))),
      h('div', { class: 'cs-sec' }, '눈금'),
      row(
        '문자',
        colorInput(s.axisText.color, (v) => (s.axisText.color = v)),
        (() => {
          const sel = h('select', { class: 'text-input cs-select' }, ...[10, 11, 12, 13, 14, 16].map((n) => h('option', { value: String(n), selected: s.axisText.size === n }, String(n)))) as HTMLSelectElement;
          sel.addEventListener('change', () => (s.axisText.size = Number(sel.value)));
          return sel;
        })(),
      ),
      row('라인', colorInput(s.axisLine, (v) => (s.axisLine = v))),
      h('div', { class: 'cs-sec' }, '캔들'),
      row('상승 / 하락', colorInput(s.up, (v) => (s.up = v)), colorInput(s.down, (v) => (s.down = v))),
    ];

    const scaleTab = (): HTMLElement[] => {
      const modes: Array<[PriceScale, string]> = [
        ['normal', '레귤러'],
        ['percent', '퍼센트'],
        ['log', '로그'],
      ];
      const sel = h('select', { class: 'text-input cs-select' }, ...modes.map(([v, t]) => h('option', { value: v, selected: sc === v }, t))) as HTMLSelectElement;
      sel.addEventListener('change', () => (sc = sel.value as PriceScale));
      const range = h('input', { type: 'range', min: 1, max: 10, step: 1, value: String(speed), class: 'cs-alpha', title: '가격축을 끌 때 확대·축소되는 빠르기' }) as HTMLInputElement;
      const out = h('span', { class: 'se-range-val' }, String(speed));
      range.addEventListener('input', () => {
        speed = Number(range.value);
        out.textContent = String(speed);
      });
      return [
        h('div', { class: 'cs-sec' }, '프라이스 스케일'),
        row('스케일 모드', sel),
        row(check('스케일 왼쪽에 두기', s.scaleLeft, (v) => (s.scaleLeft = v))),
        row('축 드래그 속도', h('span', { class: 'cs-color' }, h('span', { class: 'muted small' }, '느리게'), range, h('span', { class: 'muted small' }, '빠르게'), out)),
        h('span'),
      ];
    };

    // 기능: switches take effect at once (they are not part of OK / 취소).
    const featuresTab = (): HTMLElement[] => [
      h('div', { class: 'cs-sec' }, '기능 켜기·끄기'),
      h('p', { class: 'muted small cs-beta-note' }, '베타 기능입니다. 정확하지 않거나 바뀔 수 있습니다.'),
      ...FEATURE_FLAGS.map((f) =>
        h(
          'label',
          { class: 'cs-feature' },
          (() => {
            const box = h('input', { type: 'checkbox' }) as HTMLInputElement;
            box.checked = isFeatureOn(f.id);
            box.addEventListener('change', () => setFeature(f.id, box.checked));
            return box;
          })(),
          h('span', { class: 'cs-feature-text' }, h('span', { class: 'cs-feature-name' }, f.label, f.test ? h('span', { class: 'cs-feature-test' }, '테스트') : null), h('span', { class: 'muted small' }, f.description)),
        ),
      ),
      h('p', { class: 'muted small' }, '바로 적용되고, 다른 기기와 동기화됩니다.'),
    ];
    const tabs: Array<[string, string, () => HTMLElement[]]> = [
      ['canvas', '캔버스', canvasTab],
      ['scale', '스케일', scaleTab],
      ['features', '기능', featuresTab],
    ];
    const nav = h('nav', { class: 'cs-nav' });
    const show = (id: string) => {
      for (const b of nav.children) b.classList.toggle('on', (b as HTMLElement).dataset.tab === id);
      panel.replaceChildren(...(tabs.find((t) => t[0] === id)?.[2]() ?? []));
    };
    // 기능 is still settling: a 베타 tag beside it.
    for (const [id, label] of tabs) nav.append(h('button', { class: 'cs-tab', dataset: { tab: id }, onclick: () => show(id) }, label, id === 'features' ? h('span', { class: 'cs-beta' }, '베타') : null));

    modal.body.append(
      h('div', { class: 'cs-body' }, nav, panel),
      h(
        'div',
        { class: 'modal-actions se-actions' },
        h(
          'button',
          {
            class: 'btn cs-reset',
            onclick: () => {
              s = structuredClone(DEFAULT_CANVAS);
              speed = DEFAULT_DRAG_SPEED;
              show((nav.querySelector('.on') as HTMLElement | null)?.dataset.tab ?? 'canvas');
            },
          },
          '기본값으로 되돌리기',
        ),
        h('span', { class: 'se-spacer' }),
        h('button', { class: 'btn', onclick: () => finish(null) }, '취소'),
        h('button', { class: 'btn btn-primary', onclick: () => finish({ canvas: s, scale: sc }) }, '확인'),
      ),
    );
    show('canvas');
    modal.open();
  });
}
