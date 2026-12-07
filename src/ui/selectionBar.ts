import { styleCaps, type DrawingStyle, type LineDash } from '../chart/drawingStyle';
import { h } from './dom';

export interface SelectionHost {
  /** Overlay name and current look of a drawing; null when it is gone. */
  info(id: string): { name: string; style: DrawingStyle; locked: boolean } | null;
  /** Where to put the bar for this drawing, in pixels inside the chart box. */
  anchor(id: string): { x: number; y: number } | null;
  setStyle(id: string, patch: Partial<DrawingStyle>): void;
  edit(id: string): void;
  toggleLock(id: string): void;
  remove(id: string): void;
  /** Saved style templates for this kind of drawing (names). */
  templates?(name: string): string[];
  /** 맨 앞으로 / 앞으로 / 뒤로 / 맨 뒤로. */
  arrange?(id: string, how: 'front' | 'forward' | 'backward' | 'back'): void;
  applyTemplate?(id: string, template: string): void;
  saveTemplate?(id: string): void;
}

const SWATCHES = ['#ffffff', '#f23645', '#ff9800', '#ffeb3b', '#4caf50', '#089981', '#00bcd4', '#2962ff', '#9c27b0', '#e91e63', '#787b86', '#000000'];
const ic = (body: string) =>
  `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICON = {
  gear: ic('<path d="M10.33 4.32c.43-1.76 2.92-1.76 3.35 0a1.72 1.72 0 0 0 2.57 1.07c1.54-.94 3.31.83 2.37 2.37a1.72 1.72 0 0 0 1.06 2.57c1.76.43 1.76 2.92 0 3.35a1.72 1.72 0 0 0-1.07 2.57c.94 1.54-.83 3.31-2.37 2.37a1.72 1.72 0 0 0-2.57 1.06c-.43 1.76-2.92 1.76-3.35 0a1.72 1.72 0 0 0-2.57-1.07c-1.54.94-3.31-.83-2.37-2.37a1.72 1.72 0 0 0-1.06-2.57c-1.76-.43-1.76-2.92 0-3.35a1.72 1.72 0 0 0 1.07-2.57c-.94-1.54.83-3.31 2.37-2.37 1 .61 2.3.07 2.57-1.06z"/><circle cx="12" cy="12" r="3"/>'),
  lock: ic('<rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  unlock: ic('<rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/>'),
  trash: ic('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
  order: ic('<rect x="8" y="3" width="13" height="13" rx="1.5"/><path d="M16 21H4.5A1.5 1.5 0 0 1 3 19.5V8"/>'),
  template: ic('<path d="M7 4h10a1 1 0 0 1 1 1v15l-6-4-6 4V5a1 1 0 0 1 1-1z"/>'),
};
const DASH_ICON: Record<LineDash, string> = {
  solid: ic('<path d="M3 12h18"/>'),
  dashed: ic('<path d="M3 12h4M10 12h4M17 12h4"/>'),
  dotted: ic('<path d="M3 12h.5M8 12h.5M13 12h.5M18 12h.5" stroke-width="2.6"/>'),
};
const DASH_NEXT: Record<LineDash, LineDash> = { solid: 'dashed', dashed: 'dotted', dotted: 'solid' };
const DASH_LABEL: Record<LineDash, string> = { solid: '실선', dashed: '파선', dotted: '점선' };

/** Small toolbar that floats over a selected drawing: colours, width, dash, settings, lock, delete. */
export class SelectionBar {
  readonly el: HTMLElement;
  private id: string | null = null;
  private frame = 0;
  private palette: HTMLElement | null = null;
  /** Where the user dragged the bar to (relative to the chart); null follows the drawing. */
  private pinned: { x: number; y: number } | null = loadPinned();

  constructor(private readonly host: SelectionHost) {
    this.el = h('div', { class: 'sel-bar', role: 'toolbar', 'aria-label': '선택한 드로잉', hidden: true });
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  show(id: string | null): void {
    this.closePalette();
    this.id = id;
    if (!id || !this.host.info(id)) {
      this.el.hidden = true;
      cancelAnimationFrame(this.frame);
      return;
    }
    this.render();
    this.el.hidden = false;
    // Follow the drawing while the chart scrolls or zooms.
    const follow = () => {
      this.place();
      this.frame = requestAnimationFrame(follow);
    };
    cancelAnimationFrame(this.frame);
    follow();
  }

  refresh(): void {
    if (this.id) this.render();
  }

  private render(): void {
    const id = this.id;
    const info = id ? this.host.info(id) : null;
    if (!id || !info) return;
    const caps = styleCaps(info.name);
    const st = info.style;
    const parts: HTMLElement[] = [];
    const grip = h('button', {
      class: `sel-btn sel-grip${this.pinned ? ' on' : ''}`,
      title: this.pinned ? '끌어서 옮기기 · 더블클릭하면 다시 드로잉을 따라감' : '끌어서 옮기기',
      'aria-label': '도구 막대 옮기기',
      html: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>',
    });
    grip.addEventListener('pointerdown', (e) => this.startDrag(e));
    grip.addEventListener('dblclick', () => {
      this.pinned = null;
      savePinned(null);
      this.render();
    });
    parts.push(grip);
    if (caps.line || caps.text || caps.degree) {
      parts.push(this.swatchButton(caps.text ? '글자 색상' : '선 색상', st.color ?? '#2962ff', (c) => this.host.setStyle(id, caps.levels ? { color: c, oneColor: true } : { color: c })));
    }
    if (caps.fill && !caps.levels) {
      const opacity = st.fillOpacity ?? 12;
      parts.push(
        this.swatchButton(caps.text ? '배경 색상·투명도' : '채우기 색상·투명도', st.fill ?? st.color ?? '#2962ff', (c) => this.host.setStyle(id, { fill: c }), true, {
          value: opacity,
          set: (v) => this.host.setStyle(id, { fillOpacity: v }),
        }),
      );
    }
    if (caps.stroke) {
      const width = st.width ?? 1;
      parts.push(
        h('button', { class: 'sel-btn sel-width', title: '두께 (누를 때마다 바뀜)', 'aria-label': `두께 ${width}px`, onclick: () => this.host.setStyle(id, { width: (width % 4) + 1 }) }, `${width}px`),
      );
      const dash = st.dash ?? 'solid';
      parts.push(h('button', { class: 'sel-btn', title: `선 종류: ${DASH_LABEL[dash]} (누를 때마다 바뀜)`, 'aria-label': `선 종류 ${DASH_LABEL[dash]}`, html: DASH_ICON[dash], onclick: () => this.host.setStyle(id, { dash: DASH_NEXT[dash] }) }));
    }
    if (this.host.arrange) {
      const orderBtn: HTMLElement = h('button', {
        class: 'sel-btn',
        title: '순서 (맨 앞으로·앞으로·뒤로·맨 뒤로)',
        'aria-label': '순서',
        html: ICON.order,
        onclick: () => (this.palette ? this.closePalette() : this.openOrder(orderBtn, id)),
      });
      parts.push(orderBtn);
    }
    if (this.host.templates) {
      const tplBtn: HTMLElement = h('button', {
        class: 'sel-btn',
        title: '템플릿 (저장한 모양 적용·지금 모양 저장)',
        'aria-label': '템플릿',
        html: ICON.template,
        onclick: () => (this.palette ? this.closePalette() : this.openTemplates(tplBtn, id, info.name)),
      });
      parts.push(tplBtn);
    }
    parts.push(
      h('button', { class: 'sel-btn', title: '설정 (더블클릭)', 'aria-label': '설정', html: ICON.gear, onclick: () => this.host.edit(id) }),
      h('button', {
        class: `sel-btn${info.locked ? ' on' : ''}`,
        title: info.locked ? '잠금 풀기' : '잠그기 (움직이지 않게)',
        'aria-label': info.locked ? '잠금 풀기' : '잠그기',
        html: info.locked ? ICON.lock : ICON.unlock,
        onclick: () => this.host.toggleLock(id),
      }),
      h('button', { class: 'sel-btn', title: '삭제 (Delete)', 'aria-label': '삭제', html: ICON.trash, onclick: () => this.host.remove(id) }),
    );
    this.el.replaceChildren(...parts);
    // A style change re-renders the bar; keep an open palette (its opacity slider) in place.
    if (this.palette) this.el.append(this.palette);
  }

  private openOrder(anchor: HTMLElement, id: string): void {
    this.closePalette();
    const item = (label: string, keys: string, how: 'front' | 'forward' | 'backward' | 'back') =>
      h('button', { class: 'sel-tpl sel-order', onclick: () => { this.closePalette(); this.host.arrange?.(id, how); } }, h('span', {}, label), h('span', { class: 'muted small' }, keys));
    this.palette = h(
      'div',
      { class: 'sel-palette sel-templates' },
      item('맨 앞으로', 'Ctrl+Shift+]', 'front'),
      item('앞으로', 'Ctrl+]', 'forward'),
      item('뒤로', 'Ctrl+[', 'backward'),
      item('맨 뒤로', 'Ctrl+Shift+[', 'back'),
    );
    this.el.append(this.palette);
    this.palette.style.left = `${anchor.offsetLeft}px`;
  }

  private openTemplates(anchor: HTMLElement, id: string, name: string): void {
    this.closePalette();
    const names = this.host.templates?.(name) ?? [];
    this.palette = h(
      'div',
      { class: 'sel-palette sel-templates' },
      ...(names.length
        ? names.map((k) => h('button', { class: 'sel-tpl', onclick: () => { this.closePalette(); this.host.applyTemplate?.(id, k); } }, k))
        : [h('div', { class: 'sel-tpl-empty muted small' }, '저장한 템플릿이 없습니다')]),
      h('button', { class: 'sel-tpl add', onclick: () => { this.closePalette(); this.host.saveTemplate?.(id); } }, '+ 지금 모양을 템플릿으로 저장'),
    );
    this.el.append(this.palette);
    this.palette.style.left = `${anchor.offsetLeft}px`;
  }

  private swatchButton(label: string, color: string, pick: (c: string) => void, fill = false, opacity?: { value: number; set: (v: number) => void }): HTMLElement {
    const btn = h(
      'button',
      {
        class: 'sel-btn',
        title: label,
        'aria-label': label,
        onclick: () => (this.palette ? this.closePalette() : this.openPalette(btn, pick, opacity)),
      },
      h('span', { class: `sel-swatch${fill ? ' fill' : ''}`, style: `background:${color}` }),
    );
    return btn;
  }

  private openPalette(anchor: HTMLElement, pick: (c: string) => void, opacity?: { value: number; set: (v: number) => void }): void {
    this.closePalette();
    const custom = h('input', { type: 'color', class: 'sel-custom', title: '다른 색' }) as HTMLInputElement;
    custom.addEventListener('change', () => {
      pick(custom.value);
      this.closePalette();
    });
    this.palette = h(
      'div',
      { class: 'sel-palette' },
      ...SWATCHES.map((c) =>
        h('button', {
          class: 'sel-pal-swatch',
          style: `background:${c}`,
          title: c,
          'aria-label': c,
          onclick: () => {
            pick(c);
            this.closePalette();
          },
        }),
      ),
      custom,
    );
    if (opacity) {
      // Opacity: 0 is fully transparent, 100 fully solid.
      const range = h('input', { type: 'range', min: 0, max: 100, step: 1, value: String(opacity.value), class: 'sel-opacity', 'aria-label': '불투명도' }) as HTMLInputElement;
      const out = h('span', { class: 'sel-opacity-val' }, `${opacity.value}%`);
      range.addEventListener('input', () => {
        out.textContent = `${range.value}%`;
        opacity.set(Number(range.value));
      });
      this.palette.append(h('div', { class: 'sel-opacity-row' }, h('span', { class: 'small muted' }, '불투명도'), range, out));
    }
    this.el.append(this.palette);
    this.palette.style.left = `${anchor.offsetLeft}px`;
  }

  private closePalette(): void {
    this.palette?.remove();
    this.palette = null;
  }

  private startDrag(e: PointerEvent): void {
    const parent = this.el.parentElement;
    if (!parent) return;
    e.preventDefault();
    const box = this.el.getBoundingClientRect();
    const host = parent.getBoundingClientRect();
    const dx = e.clientX - box.left;
    const dy = e.clientY - box.top;
    const move = (ev: PointerEvent) => {
      this.pinned = this.clamp(ev.clientX - host.left - dx, ev.clientY - host.top - dy);
      this.place();
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (this.pinned) savePinned(this.pinned);
      this.render();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  private clamp(x: number, y: number): { x: number; y: number } {
    const parent = this.el.parentElement;
    const maxX = parent ? parent.clientWidth - this.el.offsetWidth - 4 : x;
    const maxY = parent ? parent.clientHeight - this.el.offsetHeight - 4 : y;
    return { x: Math.max(4, Math.min(x, maxX)), y: Math.max(4, Math.min(y, maxY)) };
  }

  private place(): void {
    if (!this.id) return;
    if (this.pinned) {
      const p = this.clamp(this.pinned.x, this.pinned.y);
      this.el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
      return;
    }
    const a = this.host.anchor(this.id);
    const parent = this.el.parentElement;
    if (!a || !parent) return;
    const w = this.el.offsetWidth;
    const x = Math.max(4, Math.min(a.x - w / 2, parent.clientWidth - w - 70));
    const y = Math.max(4, a.y - this.el.offsetHeight - 18);
    this.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
}

const PIN_KEY = 'scandle.selbar.pos';
function loadPinned(): { x: number; y: number } | null {
  try {
    const v = JSON.parse(localStorage.getItem(PIN_KEY) ?? 'null') as { x?: unknown; y?: unknown } | null;
    return v && typeof v.x === 'number' && typeof v.y === 'number' ? { x: v.x, y: v.y } : null;
  } catch {
    return null;
  }
}
function savePinned(p: { x: number; y: number } | null): void {
  try {
    if (p) localStorage.setItem(PIN_KEY, JSON.stringify(p));
    else localStorage.removeItem(PIN_KEY);
  } catch {
    /* storage blocked */
  }
}
