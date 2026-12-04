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
}

const SWATCHES = ['#ffffff', '#f23645', '#ff9800', '#ffeb3b', '#4caf50', '#089981', '#00bcd4', '#2962ff', '#9c27b0', '#e91e63', '#787b86', '#000000'];
const ic = (body: string) =>
  `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICON = {
  gear: ic('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>'),
  lock: ic('<rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  unlock: ic('<rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/>'),
  trash: ic('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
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
    if (caps.line || caps.text || caps.degree) {
      parts.push(this.swatchButton('선 색상', st.color ?? '#2962ff', (c) => this.host.setStyle(id, { color: c })));
    }
    if (caps.fill) parts.push(this.swatchButton('채우기 색상', st.fill ?? st.color ?? '#2962ff', (c) => this.host.setStyle(id, { fill: c }), true));
    if (caps.stroke) {
      const width = st.width ?? 1;
      parts.push(
        h('button', { class: 'sel-btn sel-width', title: '두께 (누를 때마다 바뀜)', 'aria-label': `두께 ${width}px`, onclick: () => this.host.setStyle(id, { width: (width % 4) + 1 }) }, `${width}px`),
      );
      const dash = st.dash ?? 'solid';
      parts.push(h('button', { class: 'sel-btn', title: `선 종류: ${DASH_LABEL[dash]} (누를 때마다 바뀜)`, 'aria-label': `선 종류 ${DASH_LABEL[dash]}`, html: DASH_ICON[dash], onclick: () => this.host.setStyle(id, { dash: DASH_NEXT[dash] }) }));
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
  }

  private swatchButton(label: string, color: string, pick: (c: string) => void, fill = false): HTMLElement {
    const btn = h(
      'button',
      {
        class: 'sel-btn',
        title: label,
        'aria-label': label,
        onclick: () => (this.palette ? this.closePalette() : this.openPalette(btn, pick)),
      },
      h('span', { class: `sel-swatch${fill ? ' fill' : ''}`, style: `background:${color}` }),
    );
    return btn;
  }

  private openPalette(anchor: HTMLElement, pick: (c: string) => void): void {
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
    this.el.append(this.palette);
    this.palette.style.left = `${anchor.offsetLeft}px`;
  }

  private closePalette(): void {
    this.palette?.remove();
    this.palette = null;
  }

  private place(): void {
    if (!this.id) return;
    const a = this.host.anchor(this.id);
    const parent = this.el.parentElement;
    if (!a || !parent) return;
    const w = this.el.offsetWidth;
    const x = Math.max(4, Math.min(a.x - w / 2, parent.clientWidth - w - 70));
    const y = Math.max(4, a.y - this.el.offsetHeight - 18);
    this.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
}
