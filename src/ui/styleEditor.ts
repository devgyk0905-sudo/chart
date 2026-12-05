import { DRAWING_TOOLS, parseFibLevels, type FibSlot } from '../chart/overlays';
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
  /** Fibonacci level grid (TradingView's 24 slots). */
  fibSlots?: FibSlot[];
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

export function loadTemplates(name: string): Record<string, DrawingStyle> {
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

export function saveTemplates(name: string, tpls: Record<string, DrawingStyle>): void {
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
  extra: { levels?: number[]; text?: string; points?: DrawingPointValue[]; hideOn?: string[]; precision?: number; fibLog?: boolean; fibSlots?: FibSlot[] },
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
  const slots: FibSlot[] = (extra.fibSlots ?? []).map((x) => ({ ...x }));
  const isFib = caps.levels && slots.length > 0;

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

    const select = <T extends string | number>(options: Array<[T, string]>, value: T, onChange: (v: T) => void) => {
      const el = h('select', { class: 'text-input se-select' }, ...options.map(([v, t]) => h('option', { value: String(v), selected: v === value }, t))) as HTMLSelectElement;
      el.addEventListener('change', () => onChange(options.find(([v]) => String(v) === el.value)![0]));
      return el;
    };
    const colorInput = (value: string, onChange: (v: string) => void, title = '') => {
      const el = h('input', { type: 'color', class: 'se-color', value, title }) as HTMLInputElement;
      el.addEventListener('input', () => onChange(el.value));
      return el;
    };
    const dashSelect = (value: LineDash, onChange: (v: LineDash) => void) => select<LineDash>([['solid', '실선'], ['dashed', '파선'], ['dotted', '점선']], value, onChange);

    /** TradingView's 피보나치 모습 tab. */
    const fibTab = (): HTMLElement[] => {
      const rows: HTMLElement[] = [];
      const own = style as DrawingStyle & { oneColor?: boolean };
      if (s.oneColor === undefined) s.oneColor = own.oneColor ?? false;
      rows.push(h('div', { class: 'se-row' }, check('트렌드라인 (두 점을 잇는 점선)', s.trend !== false, (v) => (s.trend = v)), h('div', { class: 'se-inline' }, colorInput(s.trendColor ?? '#8a929e', (v) => (s.trendColor = v)), dashSelect(s.trendDash ?? 'dashed', (v) => (s.trendDash = v)))));
      rows.push(h('div', { class: 'se-row' }, h('span', { class: 'se-label' }, '레벨 라인'), h('div', { class: 'se-inline' }, select<number>([[1, '1px'], [2, '2px'], [3, '3px'], [4, '4px']], s.width ?? 1, (v) => (s.width = v)), dashSelect(s.dash ?? 'solid', (v) => (s.dash = v)))));
      const ext = s.extendLeft && s.extendRight ? 'both' : s.extendLeft ? 'left' : s.extendRight ? 'right' : 'none';
      rows.push(h('div', { class: 'se-row' }, h('span', { class: 'se-label' }, '확장'), select<string>([['none', '늘리지 않기'], ['right', '라인 오른쪽 늘리기'], ['left', '라인 왼쪽 늘리기'], ['both', '양쪽 늘리기']], ext, (v) => {
        s.extendLeft = v === 'left' || v === 'both';
        s.extendRight = v === 'right' || v === 'both';
      })));
      const grid = h('div', { class: 'fib-grid' });
      const paintGrid = () => {
        grid.replaceChildren(
          ...slots.map((slot, i) => {
            const on = h('input', { type: 'checkbox', checked: slot.on }) as HTMLInputElement;
            const num = h('input', { class: 'text-input fib-num', type: 'number', step: 'any', value: String(slot.level), disabled: !slot.on }) as HTMLInputElement;
            // With 한가지 색만 쓰기 on, each swatch shows that colour and is locked; the level's own
            // colour is kept and comes back when it is turned off.
            const col = colorInput(s.oneColor ? (s.color ?? '#ffffff') : slot.color, (v) => (slot.color = v), s.oneColor ? '한가지 색만 쓰기가 켜져 있습니다' : '');
            col.disabled = !slot.on;
            // Locked, not disabled: a disabled colour box turns grey and would hide the one colour.
            col.classList.toggle('locked', !!s.oneColor);
            on.addEventListener('change', () => {
              slot.on = on.checked;
              num.disabled = !on.checked;
              col.disabled = !on.checked;
            });
            num.addEventListener('input', () => {
              const v = Number(num.value);
              if (num.value !== '' && Number.isFinite(v)) slot.level = v;
            });
            return h('div', { class: 'fib-cell', dataset: { i: String(i) } }, on, num, col);
          }),
          h('button', { class: 'btn btn-ghost btn-tiny', onclick: () => { slots.push({ level: 0, on: true, color: '#787b86' }); paintGrid(); } }, '+ 레벨 추가'),
        );
      };
      paintGrid();
      rows.push(h('div', { class: 'se-row' }, check('한가지 색만 쓰기', !!s.oneColor, (v) => { s.oneColor = v; paintGrid(); }), colorInput(s.color ?? '#ffffff', (v) => { s.color = v; if (s.oneColor) paintGrid(); })));
      rows.push(grid);
      const range = h('input', { type: 'range', min: 0, max: 100, step: 1, value: String(s.fillOpacity ?? 6), class: 'se-range' }) as HTMLInputElement;
      const out = h('span', { class: 'se-range-val' }, `${s.fillOpacity ?? 6}%`);
      range.addEventListener('input', () => {
        s.fillOpacity = Number(range.value);
        out.textContent = `${range.value}%`;
      });
      rows.push(h('div', { class: 'se-row' }, check('배경', s.background !== false, (v) => (s.background = v)), h('div', { class: 'se-range-wrap' }, range, out)));
      rows.push(check('리버스', !!s.reverse, (v) => (s.reverse = v)));
      rows.push(check('가격', s.showPrices !== false, (v) => (s.showPrices = v)));
      rows.push(h('div', { class: 'se-row' }, check('레벨', s.showLevels !== false, (v) => (s.showLevels = v)), select<'value' | 'percent'>([['value', '밸류'], ['percent', '퍼센트']], s.levelFormat ?? 'value', (v) => (s.levelFormat = v))));
      rows.push(h('div', { class: 'se-row' }, h('span', { class: 'se-label' }, '라벨'), h('div', { class: 'se-inline' },
        select<'left' | 'center' | 'right'>([['left', '왼쪽'], ['center', '센터'], ['right', '오른쪽']], s.labelH ?? 'left', (v) => (s.labelH = v)),
        select<'top' | 'middle' | 'bottom'>([['top', '위'], ['middle', '미들'], ['bottom', '아래']], s.labelV ?? 'top', (v) => (s.labelV = v)))));
      rows.push(h('div', { class: 'se-row' }, h('span', { class: 'se-label' }, '폰트 크기'), select<number>([10, 11, 12, 14, 16, 20, 24].map((n) => [n, String(n)] as [number, string]), s.fontSize ?? 11, (v) => (s.fontSize = v))));
      rows.push(check('로그 스케일에 따른 피보나치 레벨', fibLog, (v) => (fibLog = v)));
      rows.push(check('이 설정을 새로 그리는 같은 도구에도 적용', makeDefault, (v) => (makeDefault = v)));
      return rows;
    };

    const styleTab = (): HTMLElement[] => {
      if (isFib) return fibTab();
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
        rows.push(check('파동 비율 표시', s.waveRatios !== false, (v) => (s.waveRatios = v)));
        rows.push(check('파동 규칙 위반 경고', s.waveRules !== false, (v) => (s.waveRules = v)));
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
              if (isFib) {
                levels = slots.filter((x) => x.on).map((x) => x.level).sort((a, b) => a - b);
                if (levels.length === 0) {
                  error.textContent = '레벨을 하나 이상 켜 주세요.';
                  error.hidden = false;
                  showTab('style');
                  return;
                }
              } else if (caps.levels) {
                const parsed = parseFibLevels(levelsText);
                if (!parsed) {
                  error.textContent = '레벨을 숫자로 입력해 주세요. 예: 0, 0.382, 0.5, 0.618, 1, 1.618';
                  error.hidden = false;
                  showTab('style');
                  return;
                }
                levels = parsed;
              }
              finish({ style: s, levels, text: caps.text ? text.trim() : undefined, points: points.length ? points : undefined, hideOn: [...hideOn], makeDefault, fibLog: caps.levels ? fibLog : undefined, fibSlots: isFib ? slots : undefined });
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
