import { DRAWING_GROUPS, DRAWING_TOOLS, type DrawingGroupId, type DrawingTool } from '../chart/overlays';
import { h } from './dom';

const STORE_KEY = 'kandle.drawbar.groups';
const FAV_KEY = 'kandle.drawbar.favorites';
const FAVBAR_POS_KEY = 'kandle.drawbar.favpos';
const MOBILE = '(max-width: 600px)';

const DEFAULT_FAVORITES = [
  'segment',
  'parallelStraightLine',
  'horizontalStraightLine',
  'fibRetracement',
  'fibExtension',
  'elliottImpulse',
  'elliottCorrection',
  'headShoulders',
  'rectangle',
  'circle',
  'priceRange',
  'textNote',
];

const STAR =
  '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>';
const GRIP =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><circle cx="9" cy="7" r="1.4"/><circle cx="15" cy="7" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="17" r="1.4"/><circle cx="15" cy="17" r="1.4"/></svg>';

function shortcutText(code: string): string {
  return `Alt+${code.replace(/^Key|^Digit/, '')}`;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable: lasts for this session only */
  }
}

const visibleTools = (group?: DrawingGroupId) => DRAWING_TOOLS.filter((t) => !t.hidden && (!group || t.group === group));

/**
 * Drawing tools grouped by category. Each group shows one button: clicking the icon starts
 * the group's last-used tool, the small arrow (or right-click) lists every tool in it.
 * On phones the list opens as a sheet from the bottom of the screen.
 */
export class DrawbarGroups {
  private choices = readJson<Partial<Record<DrawingGroupId, string>>>(STORE_KEY, {});
  private favs: string[] = readJson<string[]>(FAV_KEY, DEFAULT_FAVORITES).filter((n) => DRAWING_TOOLS.some((t) => t.overlay === n));
  private flyout: HTMLElement | null = null;
  /** Called when the favourites change, so the favourites bar can redraw. */
  onFavoritesChange?: () => void;
  private readonly closeOnOutside = (e: Event) => {
    if (this.flyout && !this.flyout.contains(e.target as Node)) this.close();
  };
  private readonly closeOnEsc = (e: KeyboardEvent) => {
    if (e.key === 'Escape') this.close();
  };

  constructor(private readonly start: (overlay: string) => void) {}

  favorites(): DrawingTool[] {
    return this.favs.map((n) => DRAWING_TOOLS.find((t) => t.overlay === n)).filter((t): t is DrawingTool => !!t);
  }

  isFavorite(overlay: string): boolean {
    return this.favs.includes(overlay);
  }

  toggleFavorite(overlay: string): void {
    // Keep the order of the menus, so the bar reads like the toolbar.
    const set = new Set(this.favs);
    if (set.has(overlay)) set.delete(overlay);
    else set.add(overlay);
    this.favs = DRAWING_TOOLS.filter((t) => set.has(t.overlay)).map((t) => t.overlay);
    writeJson(FAV_KEY, this.favs);
    this.onFavoritesChange?.();
  }

  private current(group: DrawingGroupId): DrawingTool {
    const tools = visibleTools(group);
    return tools.find((t) => t.overlay === this.choices[group]) ?? tools[0];
  }

  /** Remembers the tool as its group's face, so the group button starts it next time. */
  noteUsed(overlay: string): void {
    const tool = DRAWING_TOOLS.find((t) => t.overlay === overlay);
    if (!tool || tool.hidden || this.choices[tool.group] === overlay) return;
    this.choices = { ...this.choices, [tool.group]: overlay };
    writeJson(STORE_KEY, this.choices);
  }

  /** One button per group, in toolbar order. */
  render(): HTMLElement[] {
    return DRAWING_GROUPS.filter((g) => visibleTools(g.id).length > 0).map((g) => {
      const tool = this.current(g.id);
      const many = visibleTools(g.id).length > 1;
      const openList = () => {
        if (window.matchMedia?.(MOBILE).matches) this.openSheet(g.id);
        else if (this.flyout?.dataset.group === g.id) this.close();
        else this.open(g.id, wrap);
      };
      const main = h('button', {
        class: 'tool-btn',
        dataset: { tool: tool.overlay, group: g.id },
        title: tool.shortcut ? `${tool.label} (${shortcutText(tool.shortcut)})` : tool.label,
        'aria-label': tool.label,
        html: tool.icon,
        onclick: () => {
          // Phones have no hover or right-click: the button opens the sheet.
          if (many && window.matchMedia?.(MOBILE).matches) this.openSheet(g.id);
          else this.start(tool.overlay);
        },
        oncontextmenu: (e: Event) => {
          if (!many) return;
          e.preventDefault();
          openList();
        },
      });
      const arrow = many
        ? h('button', {
            class: 'tool-more',
            title: `${g.label} 도구 모두 보기`,
            'aria-label': `${g.label} 도구 모두 보기`,
            html: '<svg viewBox="0 0 6 6" width="6" height="6" aria-hidden="true"><path d="M6 0v6H0z" fill="currentColor"/></svg>',
            onclick: (e: Event) => {
              e.stopPropagation();
              openList();
            },
          })
        : null;
      const wrap = h('div', { class: 'tool-group', dataset: { group: g.id } }, main, ...(arrow ? [arrow] : []));
      return wrap;
    });
  }

  private item(t: DrawingTool, after: () => void): HTMLElement {
    const star = h('button', {
      class: `tool-star${this.isFavorite(t.overlay) ? ' on' : ''}`,
      title: this.isFavorite(t.overlay) ? '즐겨찾기에서 빼기' : '즐겨찾기에 넣기',
      'aria-label': this.isFavorite(t.overlay) ? '즐겨찾기에서 빼기' : '즐겨찾기에 넣기',
      'aria-pressed': String(this.isFavorite(t.overlay)),
      html: STAR,
      onclick: (e: Event) => {
        e.stopPropagation();
        this.toggleFavorite(t.overlay);
        const on = this.isFavorite(t.overlay);
        star.classList.toggle('on', on);
        star.setAttribute('aria-pressed', String(on));
      },
    });
    return h(
      'div',
      {
        class: 'tool-flyout-item',
        role: 'menuitem',
        tabindex: '0',
        dataset: { tool: t.overlay },
        onclick: () => {
          after();
          this.start(t.overlay);
        },
        onkeydown: (e: KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            after();
            this.start(t.overlay);
          }
        },
      },
      h('span', { class: 'tool-flyout-icon', html: t.icon }),
      h('span', { class: 'tool-flyout-label' }, t.label),
      ...(t.shortcut ? [h('span', { class: 'tool-flyout-key' }, shortcutText(t.shortcut))] : []),
      star,
    );
  }

  private open(group: DrawingGroupId, anchor: HTMLElement): void {
    this.close();
    const rows: HTMLElement[] = [];
    let section = '';
    for (const t of visibleTools(group)) {
      if (t.section !== section) {
        section = t.section;
        rows.push(h('div', { class: 'tool-flyout-title' }, section));
      }
      rows.push(this.item(t, () => this.close()));
    }
    const flyout = h('div', { class: 'tool-flyout', role: 'menu', dataset: { group } }, ...rows);
    this.show(flyout);
    const r = anchor.getBoundingClientRect();
    const fh = flyout.offsetHeight;
    flyout.style.left = `${Math.round(r.right + 6)}px`;
    flyout.style.top = `${Math.round(Math.max(8, Math.min(r.top, window.innerHeight - fh - 8)))}px`;
  }

  /** Phone layout: category tabs over a grid of large buttons, sliding up from the bottom. */
  openSheet(group: DrawingGroupId): void {
    this.close();
    const tabs = h('div', { class: 'tool-sheet-tabs', role: 'tablist' });
    const grid = h('div', { class: 'tool-sheet-grid' });
    const show = (id: DrawingGroupId) => {
      for (const b of tabs.children) b.classList.toggle('on', (b as HTMLElement).dataset.group === id);
      grid.replaceChildren(
        ...visibleTools(id).map((t) =>
          h(
            'button',
            {
              class: 'tool-sheet-item',
              dataset: { tool: t.overlay },
              onclick: () => {
                this.close();
                this.start(t.overlay);
              },
            },
            h('span', { class: 'tool-sheet-icon', html: t.icon }),
            h('span', { class: 'tool-sheet-label' }, t.label.replace(/^엘리어트 /, '').replace(/ \(.*\)$/, '')),
            h('span', {
              class: `tool-star tool-sheet-star${this.isFavorite(t.overlay) ? ' on' : ''}`,
              role: 'button',
              'aria-label': '즐겨찾기',
              html: STAR,
              onclick: (e: Event) => {
                e.stopPropagation();
                this.toggleFavorite(t.overlay);
                (e.currentTarget as HTMLElement).classList.toggle('on', this.isFavorite(t.overlay));
              },
            }),
          ),
        ),
      );
    };
    for (const g of DRAWING_GROUPS) {
      if (visibleTools(g.id).length === 0) continue;
      tabs.append(h('button', { class: 'tool-sheet-tab', role: 'tab', dataset: { group: g.id }, onclick: () => show(g.id) }, g.label));
    }
    const sheet = h('div', { class: 'tool-flyout tool-sheet', role: 'dialog', 'aria-label': '드로잉 도구', dataset: { group } }, h('div', { class: 'tool-sheet-grab' }), tabs, grid);
    show(group);
    this.show(sheet);
  }

  private show(el: HTMLElement): void {
    document.body.append(el);
    this.flyout = el;
    setTimeout(() => {
      document.addEventListener('pointerdown', this.closeOnOutside, true);
      document.addEventListener('keydown', this.closeOnEsc, true);
    }, 0);
  }

  close(): void {
    this.flyout?.remove();
    this.flyout = null;
    document.removeEventListener('pointerdown', this.closeOnOutside, true);
    document.removeEventListener('keydown', this.closeOnEsc, true);
  }
}

/** The floating bar of favourite tools over the chart, movable by its grip. */
export class FavoritesBar {
  readonly el: HTMLElement;
  private readonly items: HTMLElement;

  constructor(
    private readonly groups: DrawbarGroups,
    private readonly start: (overlay: string) => void,
  ) {
    const grip = h('span', { class: 'fav-grip', title: '끌어서 옮기기', html: GRIP });
    this.items = h('div', { class: 'fav-items' });
    this.el = h('div', { class: 'fav-bar', role: 'toolbar', 'aria-label': '즐겨찾기 도구' }, grip, this.items);
    grip.addEventListener('pointerdown', (e) => this.drag(e));
    groups.onFavoritesChange = () => this.render();
    this.render();
  }

  render(active: string | null = null): void {
    const tools = this.groups.favorites();
    this.el.hidden = tools.length === 0;
    this.items.replaceChildren(
      ...tools.map((t) =>
        h('button', {
          class: `fav-btn${t.overlay === active ? ' active' : ''}`,
          dataset: { tool: t.overlay },
          title: t.shortcut ? `${t.label} (${shortcutText(t.shortcut)})` : t.label,
          'aria-label': t.label,
          html: t.icon,
          onclick: () => this.start(t.overlay),
        }),
      ),
    );
    this.place();
  }

  setActive(active: string | null): void {
    for (const b of this.items.children) b.classList.toggle('active', (b as HTMLElement).dataset.tool === active);
  }

  /** Puts the bar where it was left, kept inside the chart. Position is a fraction of the chart size. */
  place(): void {
    const parent = this.el.parentElement;
    if (!parent) return;
    const pos = readJson<{ x: number; y: number } | null>(FAVBAR_POS_KEY, null);
    const pw = parent.clientWidth;
    const ph = parent.clientHeight;
    const w = this.el.offsetWidth;
    const hgt = this.el.offsetHeight;
    const x = pos ? pos.x * pw : (pw - w) / 2;
    const y = pos ? pos.y * ph : 8;
    this.el.style.left = `${Math.round(Math.max(4, Math.min(x, pw - w - 4)))}px`;
    this.el.style.top = `${Math.round(Math.max(4, Math.min(y, ph - hgt - 4)))}px`;
  }

  private drag(e: PointerEvent): void {
    const parent = this.el.parentElement;
    if (!parent || e.button !== 0) return;
    e.preventDefault();
    const box = parent.getBoundingClientRect();
    const start = { x: e.clientX, y: e.clientY, left: this.el.offsetLeft, top: this.el.offsetTop };
    const move = (ev: PointerEvent) => {
      const left = Math.max(4, Math.min(start.left + ev.clientX - start.x, box.width - this.el.offsetWidth - 4));
      const top = Math.max(4, Math.min(start.top + ev.clientY - start.y, box.height - this.el.offsetHeight - 4));
      this.el.style.left = `${left}px`;
      this.el.style.top = `${top}px`;
    };
    const end = () => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', end);
      document.removeEventListener('pointercancel', end);
      writeJson(FAVBAR_POS_KEY, { x: this.el.offsetLeft / box.width, y: this.el.offsetTop / box.height });
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
  }
}
