import { DRAWING_TOOLS, parseFibLevels } from '../chart/overlays';
import { WAVE_DEGREES, sanitizeStyle, styleCaps, type DrawingStyle, type LineDash, type WaveDegree } from '../chart/drawingStyle';
import { h } from './dom';
import { createModal, promptText } from './modal';

export interface DrawingPointValue {
  timestamp: number;
  value: number;
}

export interface StyleEditResult {
  style: DrawingStyle;
  levels?: number[];
  text?: string;
  points?: DrawingPointValue[];
  /** Timeframe kinds the drawing is hidden on: minute, hour, day, week, month. */
  hideOn: string[];
  /** Use this look for new drawings of the same tool. */
  makeDefault: boolean;
  /** Fibonacci levels by ratio (log scale); only for Fibonacci tools. */
  fibLog?: boolean;
}

export const TIMEFRAME_KINDS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'minute', label: '분봉' },
  { id: 'hour', label: '시간봉' },
  { id: 'day', label: '일봉' },
  { id: 'week', label: '주봉' },
  { id: 'month', label: '달봉 (달·6달)' },
];

const SWATCHES = ['#ffffff', '#f23645', '#ff9800', '#ffeb3b', '#4caf50', '#089981', '#00bcd4', '#2962ff', '#9c27b0', '#e91e63', '#787b86', '#000000'];
const TPL_KEY = (name: string) => `kandle.templates.${name}`;

function loadTemplates(name: string): Record<string, DrawingStyle> {
  try {
    const raw = JSON.parse(window.localStorage.getItem(TPL_KEY(name)) ?? '{}') as Record<string, unknown>;
    const out: Record<string, DrawingStyle> = {};
    for (const [k, v] of Object.entries(raw)) {
      const st = sanitizeStyle(v);
      if (st) out[k] = st;
    }
    return out;
  } catch {
    return {};
  }
}

function saveTemplates(name: string, tpls: Record<string, DrawingStyle>): void {
  try {
    window.localStorage.setItem(TPL_KEY(name), JSON.stringify(tpls));
  } catch {
    /* storage unavailable */
  }
}

function colorField(label: string, value: string, onChange: (v: string) => void): HTMLElement {
  const input = h('input', { type: 'color', class: 'se-color', value }) as HTMLInputElement;
  input.addEventListener('input', () => onChange(input.value));
  const swatches = SWATCHES.map((c) =>
    h('button', {
      class: 'se-swatch',
      style: `background:${c}`,
      title: c,
      'aria-label': c,
      onclick: () => {
        input.value = c;
        onChange(c);
      },
    }),
  );
  return h('div', { class: 'se-row' }, h('span', { class: 'se-label' }, label), h('div', { class: 'se-colors' }, input, ...swatches));
}

function segmented<T extends string | number>(label: string, options: Array<{ value: T; text: string }>, value: T, onChange: (v: T) => void): HTMLElement {
  const buttons = options.map((o) =>
    h(
      'button',
      {
        class: `se-seg${o.value === value ? ' active' : ''}`,
        onclick: (e: Event) => {
          for (const b of buttons) b.classList.remove('active');
          (e.currentTarget as HTMLElement).classList.add('active');
          onChange(o.value);
        },
      },
      o.text,
    ),
  );
  return h('div', { class: 'se-row' }, h('span', { class: 'se-label' }, label), h('div', { class: 'se-segs' }, ...buttons));
}

function check(label: string, value: boolean, onChange: (v: boolean) => void): HTMLElement {
  const input = h('input', { type: 'checkbox', checked: value }) as HTMLInputElement;
  input.addEventListener('change', () => onChange(input.checked));
  return h('label', { class: 'se-check' }, input, h('span', {}, label));
}

/** "2026-12-03T09:30" in local time, for a datetime-local input. */
function toLocalInput(ts: number): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Settings dialog for one drawing, with Style, Coordinates and Visibility tabs. Resolves null when cancelled. */
export function editDrawingStyle(
  name: string,
  style: DrawingStyle,
  extra: { levels?: number[]; text?: string; points?: DrawingPointValue[]; hideOn?: string[]; precision?: number; fibLog?: boolean },
): Promise<StyleEditResult | null> {
  const caps = styleCaps(name);
  let s: DrawingStyle = { ...style };
  const tool = DRAWING_TOOLS.find((t) => t.overlay === name);
  const points = (extra.points ?? []).map((p) => ({ ...p }));
  const hideOn = new Set(extra.hideOn ?? []);
  let levelsText = (extra.levels ?? []).join(', ');
  let text = extra.text ?? '';
  let makeDefault = true;
  let fibLog = extra.fibLog ?? false;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (r: StyleEditResult | null) => {
      if (settled) return;
      settled = true;
      modal.close();
      modal.root.remove();
      resolve(r);
    };
    const modal = createModal(`${tool?.label ?? name} 설정`, { className: 'modal-small se-modal', onClose: () => finish(null) });
    const panel = h('div', { class: 'se-form' });
    const error = h('p', { class: 'se-error', hidden: true });

    const styleTab = (): HTMLElement[] => {
      const rows: HTMLElement[] = [];
      if (caps.text) {
        const ta = h('textarea', { class: 'text-input', rows: 2, maxlength: 280 }) as HTMLTextAreaElement;
        ta.value = text;
        ta.addEventListener('input', () => (text = ta.value));
        rows.push(h('div', { class: 'se-row col' }, h('span', { class: 'se-label' }, '텍스트'), ta));
      }
      if (caps.line || caps.text || caps.degree) rows.push(colorField(caps.text ? '글자 색상' : '색상', s.color ?? '#2962ff', (v) => (s.color = v)));
      if (caps.stroke) {
        rows.push(segmented('두께', [1, 2, 3, 4].map((n) => ({ value: n, text: `${n}px` })), s.width ?? 1, (v) => (s.width = v)));
        rows.push(
          segmented<LineDash>(
            '선 종류',
            [
              { value: 'solid', text: '실선' },
              { value: 'dashed', text: '파선' },
              { value: 'dotted', text: '점선' },
            ],
            s.dash ?? 'solid',
            (v) => (s.dash = v),
          ),
        );
      }
      if (caps.fill) {
        rows.push(colorField(caps.text ? '배경 색상' : name === 'parallelStraightLine' ? '채널 내부' : '채우기', s.fill ?? s.color ?? '#2962ff', (v) => (s.fill = v)));
        const range = h('input', { type: 'range', min: 0, max: 100, step: 1, value: String(s.fillOpacity ?? 12), class: 'se-range' }) as HTMLInputElement;
        const out = h('span', { class: 'se-range-val' }, `${s.fillOpacity ?? 12}%`);
        range.addEventListener('input', () => {
          s.fillOpacity = Number(range.value);
          out.textContent = `${range.value}%`;
        });
        rows.push(h('div', { class: 'se-row' }, h('span', { class: 'se-label' }, caps.text ? '배경 불투명도' : '불투명도'), h('div', { class: 'se-range-wrap' }, range, out)));
      }
      if (caps.middle) rows.push(h('div', { class: 'se-row' }, h('span', { class: 'se-label' }, '중앙선'), check('표시', !!s.middle, (v) => (s.middle = v))));
      if (caps.extend) {
        rows.push(
          h(
            'div',
            { class: 'se-row' },
            h('span', { class: 'se-label' }, '연장'),
            h('div', { class: 'se-checks' }, check('왼쪽', !!s.extendLeft, (v) => (s.extendLeft = v)), check('오른쪽', !!s.extendRight, (v) => (s.extendRight = v))),
          ),
        );
      }
      if (caps.degree) {
        const sel = h('select', { class: 'text-input se-select' }, ...WAVE_DEGREES.map((d) => h('option', { value: d.id, selected: (s.degree ?? 'plain') === d.id }, d.label))) as HTMLSelectElement;
        sel.addEventListener('change', () => (s.degree = sel.value as WaveDegree));
        rows.push(h('div', { class: 'se-row' }, h('span', { class: 'se-label' }, '파동 표기'), sel));
      }
      if (caps.levels) {
        const ta = h('textarea', { class: 'text-input', rows: 2 }) as HTMLTextAreaElement;
        ta.value = levelsText;
        ta.addEventListener('input', () => (levelsText = ta.value));
        rows.push(h('div', { class: 'se-row col' }, h('span', { class: 'se-label' }, '레벨 (쉼표로 구분)'), ta));
        rows.push(h('div', { class: 'se-row' }, h('span', { class: 'se-label' }, '계산 방식'), check('로그 스케일 기준 레벨 (TradingView와 같음)', fibLog, (v) => (fibLog = v))));
      }
      rows.push(check('이 설정을 새로 그리는 같은 도구에도 적용', makeDefault, (v) => (makeDefault = v)));
      return rows;
    };

    const coordTab = (): HTMLElement[] => {
      if (points.length === 0) return [h('p', { class: 'muted small' }, '이 드로잉은 좌표를 편집할 수 없습니다.')];
      return points.map((p, i) => {
        const price = h('input', { class: 'text-input se-num', type: 'number', step: 'any', value: String(Number(p.value.toFixed(extra.precision ?? 4))) }) as HTMLInputElement;
        price.addEventListener('input', () => {
          const v = Number(price.value);
          if (Number.isFinite(v)) p.value = v;
        });
        const when = h('input', { class: 'text-input se-date', type: 'datetime-local', value: toLocalInput(p.timestamp) }) as HTMLInputElement;
        when.addEventListener('change', () => {
          const t = new Date(when.value).getTime();
          if (Number.isFinite(t)) p.timestamp = t;
        });
        return h('div', { class: 'se-row' }, h('span', { class: 'se-label' }, `점 ${i + 1}`), h('div', { class: 'se-coord' }, price, when));
      });
    };

    const visTab = (): HTMLElement[] => [
      h('p', { class: 'muted small se-help' }, '체크를 끈 봉 단위에서는 이 드로잉이 보이지 않습니다. 예: 주봉 채널을 일봉에서 숨기기'),
      h(
        'div',
        { class: 'se-checks col' },
        ...TIMEFRAME_KINDS.map((k) =>
          check(k.label, !hideOn.has(k.id), (v) => {
            if (v) hideOn.delete(k.id);
            else hideOn.add(k.id);
          }),
        ),
      ),
    ];

    const tabs: Array<{ id: string; label: string; build: () => HTMLElement[] }> = [
      { id: 'style', label: '스타일', build: styleTab },
      { id: 'coords', label: '좌표', build: coordTab },
      { id: 'vis', label: '표시 주기', build: visTab },
    ];
    let current = 'style';
    const tabBar = h('div', { class: 'se-tabs', role: 'tablist' });
    const showTab = (id: string) => {
      current = id;
      for (const b of tabBar.children) b.classList.toggle('on', (b as HTMLElement).dataset.tab === id);
      panel.replaceChildren(...(tabs.find((t) => t.id === id)?.build() ?? []));
    };
    for (const t of tabs) tabBar.append(h('button', { class: 'se-tab', role: 'tab', dataset: { tab: t.id }, onclick: () => showTab(t.id) }, t.label));

    // Templates: named looks per tool, e.g. "주봉 채널".
    const tplSelect = h('select', { class: 'text-input se-tpl', 'aria-label': '템플릿' }) as HTMLSelectElement;
    const fillTemplates = () => {
      const tpls = loadTemplates(name);
      tplSelect.replaceChildren(
        h('option', { value: '' }, '템플릿'),
        ...Object.keys(tpls).map((k) => h('option', { value: `use:${k}` }, k)),
        h('option', { value: 'save' }, '+ 현재 설정을 템플릿으로 저장'),
        ...(Object.keys(tpls).length > 0 ? [h('option', { value: 'delete' }, '선택한 템플릿 삭제...')] : []),
      );
    };
    let lastTemplate = '';
    tplSelect.addEventListener('change', async () => {
      const v = tplSelect.value;
      tplSelect.value = '';
      if (v.startsWith('use:')) {
        const k = v.slice(4);
        const st = loadTemplates(name)[k];
        if (st) {
          s = { ...s, ...st };
          lastTemplate = k;
          showTab('style');
        }
      } else if (v === 'save') {
        const k = await promptText('템플릿 이름', lastTemplate || '주봉 채널');
        if (k && k.trim()) {
          saveTemplates(name, { ...loadTemplates(name), [k.trim()]: { ...s } });
          lastTemplate = k.trim();
          fillTemplates();
        }
      } else if (v === 'delete') {
        const k = await promptText('삭제할 템플릿 이름', lastTemplate);
        if (k) {
          const tpls = loadTemplates(name);
          delete tpls[k.trim()];
          saveTemplates(name, tpls);
          fillTemplates();
        }
      }
    });
    fillTemplates();

    modal.body.append(
      tabBar,
      panel,
      error,
      h(
        'div',
        { class: 'modal-actions se-actions' },
        caps.line || caps.fill || caps.degree || caps.text ? tplSelect : h('span'),
        h('span', { class: 'se-spacer' }),
        h('button', { class: 'btn', onclick: () => finish(null) }, '취소'),
        h(
          'button',
          {
            class: 'btn btn-primary',
            onclick: () => {
              let levels: number[] | undefined;
              if (caps.levels) {
                const parsed = parseFibLevels(levelsText);
                if (!parsed) {
                  error.textContent = '레벨을 숫자로 입력해 주세요. 예: 0, 0.382, 0.5, 0.618, 1, 1.618';
                  error.hidden = false;
                  showTab('style');
                  return;
                }
                levels = parsed;
              }
              finish({ style: s, levels, text: caps.text ? text.trim() : undefined, points: points.length ? points : undefined, hideOn: [...hideOn], makeDefault, fibLog: caps.levels ? fibLog : undefined });
            },
          },
          '확인',
        ),
      ),
    );
    showTab(current);
    modal.open();
  });
}
