import { autoScroll, flip, lift } from './dragFx';
import { DRAWING_TOOLS } from '../chart/overlays';
import type { DrawingFolder } from '../store/layout';
import { h, ICONS } from './dom';
import { promptText } from './modal';

export interface TreeItem {
  id: string;
  name: string;
  hidden: boolean;
  folder?: string;
  text?: string;
  locked?: boolean;
}

export interface ObjectTreeHost {
  items(): TreeItem[];
  folders(): DrawingFolder[];
  setFolders(folders: DrawingFolder[]): void;
  setHidden(id: string, hidden: boolean): void;
  setFolder(id: string, folder: string | undefined): void;
  setLocked?(id: string, locked: boolean): void;
  /** List drag: the drawings shown, newest first, in their new order (hidden ones keep their place). */
  reorder?(idsNewestFirst: string[]): void;
  remove(ids: string[]): void;
  select(id: string): void;
  exportAll(): void;
  edit(id: string): void;
  importAll(): void;
  /** Copies every drawing on this chart, to paste on another symbol. */
  copyAll(): void;
  paste(): void;
  /** Picks another symbol's saved drawings and adds them here, without opening that chart. */
  importFromSymbol(): void;
  /** Drawings picked together; dragging one of them on the chart moves them all. */
  setGroup(ids: string[]): void;
  /** Indicators on the chart (built in and scripts), shown above the drawings. */
  indicators?(): Array<{ id: string; name: string; hidden: boolean }>;
  setIndicatorHidden?(id: string, hidden: boolean): void;
  deleteIndicator?(id: string): void;
  indicatorSettings?(id: string): void;
}

const svg = (body: string, size = 16) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const TREE_ICONS = {
  layers: svg('<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>', 20),
  eye: svg('<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.5"/>'),
  eyeOff: svg('<path d="M3 3l18 18"/><path d="M10.6 6.1A10.8 10.8 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.2 3.9M6.6 6.6C3.7 8.3 2 12 2 12s3.5 6 10 6c1.7 0 3.2-.4 4.4-1"/>'),
  trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
  folder: svg('<path d="M3 6h6l2 2h10v11H3z"/>'),
  folderPlus: svg('<path d="M3 6h6l2 2h10v11H3z"/><path d="M12 11v5M9.5 13.5h5"/>'),
  move: svg('<path d="M3 6h6l2 2h10v11H3z"/><path d="M9 14h6M13 12l2 2-2 2"/>'),
  chevron: svg('<path d="m9 6 6 6-6 6"/>', 14),
  lock: svg('<rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  unlock: svg('<rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/>'),
};

const GRIP_ICON =
  '<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/></svg>';

function newId(): string {
  return `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * TradingView-style object tree: every drawing on the symbol, folders to group them,
 * eye toggles to hide them, and delete. Desktop can drag rows onto folders; every device
 * can use the move button, which opens the system picker.
 */
export class ObjectTree {
  readonly el: HTMLElement;
  private readonly list: HTMLElement;
  private dragId: string | null = null;
  /** The drawings a drag carries: every picked one when the dragged row is among them. */
  private dragIds(): string[] {
    if (!this.dragId) return [];
    return this.group.has(this.dragId) && this.group.size > 1 ? [...this.group] : [this.dragId];
  }
  open = false;

  constructor(private readonly host: ObjectTreeHost) {
    this.list = h('div', { class: 'ot-list' });
    this.el = h(
      'section',
      { class: 'ot-panel', 'aria-label': '오브젝트 트리', hidden: true },
      h(
        'header',
        { class: 'ot-head' },
        h('span', { class: 'ot-title' }, '오브젝트 트리'),
        h('button', { class: 'ot-btn', title: '새 폴더 (고른 드로잉이 있으면 그 폴더로 묶기)', 'aria-label': '새 폴더', html: TREE_ICONS.folderPlus, onclick: () => void this.addFolder([...this.group]) }),
        h('button', { class: 'ot-btn', title: '백업 파일로 내보내기 (모든 종목)', 'aria-label': '백업 내보내기', html: svg('<path d="M12 4v11M7 10l5 5 5-5"/><path d="M4 19h16"/>'), onclick: () => this.host.exportAll() }),
        h('button', { class: 'ot-btn', title: '백업 파일 불러오기', 'aria-label': '백업 불러오기', html: svg('<path d="M12 15V4M7 9l5-5 5 5"/><path d="M4 19h16"/>'), onclick: () => this.host.importAll() }),
        h('button', { class: 'ot-btn', title: '이 종목 드로잉 모두 복사 (다른 종목에서 붙여넣기)', 'aria-label': '드로잉 모두 복사', html: svg('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>'), onclick: () => this.host.copyAll() }),
        h('button', { class: 'ot-btn', title: '다른 종목의 드로잉 가져오기 (그 차트를 열지 않고)', 'aria-label': '다른 종목 드로잉 가져오기', html: svg('<path d="M4 12h11M11 8l4 4-4 4"/><path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4"/>'), onclick: () => this.host.importFromSymbol() }),
        h('button', { class: 'ot-btn', title: '복사한 드로잉 붙여넣기 (Ctrl+V)', 'aria-label': '드로잉 붙여넣기', html: svg('<path d="M9 4h6v3H9z"/><path d="M15 5h3a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h3"/>'), onclick: () => this.host.paste() }),
        h('button', { class: 'ot-btn', title: '모두 숨기기/보이기', 'aria-label': '모두 숨기기/보이기', html: TREE_ICONS.eye, onclick: () => this.toggleAll() }),
        h('button', { class: 'ot-btn', title: '닫기', 'aria-label': '닫기', html: ICONS.close, onclick: () => this.setOpen(false) }),
      ),
      this.list,
    );
    // Dropping on empty list space takes a drawing out of its folder.
    this.list.addEventListener('dragover', (e) => {
      if (!this.dragId) return;
      e.preventDefault();
      // Over a folder that folder lights up; elsewhere the whole list does (= out of any folder).
      this.list.classList.toggle('drop-root', !(e.target as HTMLElement).closest('.ot-folder'));
    });
    this.list.addEventListener('dragleave', (e) => {
      if (!this.list.contains(e.relatedTarget as Node)) this.list.classList.remove('drop-root');
    });
    this.list.addEventListener('drop', (e) => {
      if (!this.dragId || (e.target as HTMLElement).closest('.ot-folder')) return;
      e.preventDefault();
      for (const id of this.dragIds()) this.host.setFolder(id, undefined);
      this.list.classList.remove('drop-root');
      this.dragId = null;
      this.refresh();
    });
  }

  setOpen(open: boolean): void {
    this.open = open;
    this.el.hidden = !open;
    if (open) this.refresh();
    this.onToggle?.(open);
  }

  onToggle?: (open: boolean) => void;

  private group = new Set<string>();
  private lastPicked: string | null = null;
  /** The drawing selected on the chart, highlighted in the list. */
  private selectedId: string | null = null;

  /** Drawings picked together on the chart (Ctrl+click): the same rows are picked here. */
  showGroup(ids: string[]): void {
    this.group = new Set(ids);
    this.refresh();
  }

  /** Chart selection changed: highlight that drawing's row and bring it into view. */
  setSelected(id: string | null): void {
    this.selectedId = id;
    if (id) this.lastPicked = id;
    for (const row of this.list.querySelectorAll<HTMLElement>('.ot-item')) {
      const on = row.dataset.id === id;
      row.classList.toggle('selected', on);
      if (on && this.open) row.scrollIntoView({ block: 'nearest' });
    }
  }

  /** Click: select one. Ctrl/⌘+click: add or remove. Shift+click: everything between. */
  private pick(id: string, e: MouseEvent): void {
    if (e.shiftKey && this.lastPicked) {
      const order = [...this.list.querySelectorAll<HTMLElement>('.ot-item')].map((r) => r.dataset.id ?? '');
      const a = order.indexOf(this.lastPicked);
      const b = order.indexOf(id);
      if (a >= 0 && b >= 0) for (const x of order.slice(Math.min(a, b), Math.max(a, b) + 1)) this.group.add(x);
      if (this.group.size === 0) this.group.add(id);
    } else if (e.ctrlKey || e.metaKey) {
      if (this.group.size === 0 && this.lastPicked && this.lastPicked !== id) this.group.add(this.lastPicked);
      this.group.has(id) ? this.group.delete(id) : this.group.add(id);
    } else {
      this.group.clear();
      this.host.select(id);
    }
    this.lastPicked = id;
    this.groupChanged();
  }

  private groupChanged(): void {
    const ids = new Set(this.host.items().map((i) => i.id));
    for (const id of [...this.group]) if (!ids.has(id)) this.group.delete(id);
    this.host.setGroup([...this.group]);
    this.refresh();
  }

  refresh(): void {
    if (!this.open) return;
    const items = this.host.items().slice().reverse();
    const folders = this.host.folders();
    const known = new Set(folders.map((f) => f.id));
    const rows: HTMLElement[] = [];
    for (const f of folders) {
      const children = items.filter((i) => i.folder === f.id);
      rows.push(this.folderRow(f, children.length));
      if (!f.collapsed) for (const item of children) rows.push(this.itemRow(item, folders, true, !!f.hidden));
    }
    for (const item of items.filter((i) => !i.folder || !known.has(i.folder))) rows.push(this.itemRow(item, folders, false, false));
    if (rows.length === 0) rows.push(h('p', { class: 'ot-empty' }, '이 종목에 그린 드로잉이 없습니다.'));
    const inds = this.host.indicators?.() ?? [];
    if (inds.length) {
      rows.unshift(
        h('div', { class: 'ot-subtitle' }, '지표'),
        ...inds.map((ind) =>
          h(
            'div',
            { class: `ot-row ot-indicator${ind.hidden ? ' is-hidden' : ''}` },
            h('span', { class: 'ot-icon', html: svg('<path d="M3 17l5-6 4 4 5-7 4 5"/>') }),
            h('span', { class: 'ot-name', title: `${ind.name} · 더블클릭: 설정`, ondblclick: () => this.host.indicatorSettings?.(ind.id) }, ind.name),
            h('button', { class: 'ot-btn', title: '설정', 'aria-label': '설정', html: svg('<path d="M10.33 4.32c.43-1.76 2.92-1.76 3.35 0a1.72 1.72 0 0 0 2.57 1.07c1.54-.94 3.31.83 2.37 2.37a1.72 1.72 0 0 0 1.06 2.57c1.76.43 1.76 2.92 0 3.35a1.72 1.72 0 0 0-1.07 2.57c.94 1.54-.83 3.31-2.37 2.37a1.72 1.72 0 0 0-2.57 1.06c-.43 1.76-2.92 1.76-3.35 0a1.72 1.72 0 0 0-2.57-1.07c-1.54.94-3.31-.83-2.37-2.37a1.72 1.72 0 0 0-1.06-2.57c-1.76-.43-1.76-2.92 0-3.35a1.72 1.72 0 0 0 1.07-2.57c-.94-1.54.83-3.31 2.37-2.37 1 .61 2.3.07 2.57-1.06z"/><circle cx="12" cy="12" r="3"/>'), onclick: () => this.host.indicatorSettings?.(ind.id) }),
            h('button', { class: 'ot-btn', title: ind.hidden ? '보이기' : '숨기기', 'aria-label': ind.hidden ? '보이기' : '숨기기', html: ind.hidden ? TREE_ICONS.eyeOff : TREE_ICONS.eye, onclick: () => { this.host.setIndicatorHidden?.(ind.id, !ind.hidden); this.refresh(); } }),
            h('button', { class: 'ot-btn', title: '지우기', 'aria-label': '지우기', html: TREE_ICONS.trash, onclick: () => { this.host.deleteIndicator?.(ind.id); this.refresh(); } }),
          ),
        ),
        h('div', { class: 'ot-subtitle' }, '드로잉'),
      );
    }
    const live = new Set(items.map((i) => i.id));
    const picked = [...this.group].filter((id) => live.has(id)).length;
    const head =
      picked > 1
        ? [
            h(
              'div',
              { class: 'ot-groupbar' },
              h('span', {}, `${picked}개 선택 · 차트에서 그중 하나의 선을 끌면 함께 움직입니다`),
              h('button', {
                class: 'btn small btn-ghost',
                onclick: () => {
                  this.group.clear();
                  this.groupChanged();
                },
              }, '선택 해제'),
            ),
          ]
        : [];
    this.list.replaceChildren(...head, ...rows);
  }

  private folderRow(f: DrawingFolder, count: number): HTMLElement {
    const row = h(
      'div',
      { class: `ot-row ot-folder${f.hidden ? ' is-hidden' : ''}`, dataset: { folder: f.id } },
      h('button', {
        class: `ot-chevron${f.collapsed ? '' : ' open'}`,
        'aria-label': f.collapsed ? '펼치기' : '접기',
        html: TREE_ICONS.chevron,
        onclick: () => this.updateFolder(f.id, { collapsed: !f.collapsed }),
      }),
      h('span', { class: 'ot-icon', html: TREE_ICONS.folder }),
      h(
        'span',
        {
          class: 'ot-name',
          title: '더블클릭: 이름 바꾸기 · Ctrl+클릭: 폴더 안 드로잉 모두 고르기',
          ondblclick: () => void this.renameFolder(f),
          onclick: (e: MouseEvent) => {
            if (!(e.ctrlKey || e.metaKey)) return;
            const ids = this.host.items().filter((i) => i.folder === f.id).map((i) => i.id);
            const all = ids.every((id) => this.group.has(id));
            for (const id of ids) all ? this.group.delete(id) : this.group.add(id);
            this.groupChanged();
          },
        },
        `${f.name} (${count})`,
      ),
      h('button', { class: 'ot-btn', title: '이름 바꾸기', 'aria-label': '이름 바꾸기', html: svg('<path d="M4 20h4L19 9l-4-4L4 16z"/>'), onclick: () => void this.renameFolder(f) }),
      h('button', {
        class: 'ot-btn',
        title: f.hidden ? '보이기' : '숨기기',
        'aria-label': f.hidden ? '보이기' : '숨기기',
        html: f.hidden ? TREE_ICONS.eyeOff : TREE_ICONS.eye,
        onclick: () => this.updateFolder(f.id, { hidden: !f.hidden }),
      }),
      (() => {
        const kids = this.host.items().filter((i) => i.folder === f.id);
        const allLocked = kids.length > 0 && kids.every((i) => i.locked);
        return h('button', {
          class: `ot-btn ot-lock${allLocked ? ' on' : ''}`,
          title: allLocked ? '폴더 안 드로잉 잠금 풀기' : '폴더 안 드로잉 모두 잠그기',
          'aria-label': allLocked ? '잠금 풀기' : '잠그기',
          html: allLocked ? TREE_ICONS.lock : TREE_ICONS.unlock,
          onclick: () => {
            for (const i of kids) this.host.setLocked?.(i.id, !allLocked);
            this.refresh();
          },
        });
      })(),
      h('button', { class: 'ot-btn', title: '폴더 삭제', 'aria-label': '폴더 삭제', html: TREE_ICONS.trash, onclick: () => this.deleteFolder(f) }),
    );
    row.addEventListener('dragover', (e) => {
      if (!this.dragId) return;
      e.preventDefault();
      row.classList.add('drop');
    });
    row.addEventListener('dragleave', (e) => {
      if (!row.contains(e.relatedTarget as Node)) row.classList.remove('drop');
    });
    row.addEventListener('drop', (e) => {
      if (!this.dragId) return;
      e.preventDefault();
      e.stopPropagation();
      for (const id of this.dragIds()) this.host.setFolder(id, f.id);
      this.dragId = null;
      this.refresh();
    });
    return row;
  }

  private itemRow(item: TreeItem, folders: DrawingFolder[], nested: boolean, folderHidden: boolean): HTMLElement {
    const tool = DRAWING_TOOLS.find((t) => t.overlay === item.name);
    const label = item.name === 'textNote' && item.text ? `텍스트: ${item.text}` : (tool?.label ?? item.name);
    const move = h(
      'select',
      {
        class: 'ot-move-select',
        title: '폴더로 이동',
        'aria-label': '폴더로 이동',
        onchange: (e: Event) => {
          const v = (e.target as HTMLSelectElement).value;
          if (v === '__new') void this.addFolder(this.group.has(item.id) ? [...this.group] : [item.id]);
          else this.host.setFolder(item.id, v || undefined);
          this.refresh();
        },
      },
      h('option', { value: '', selected: !item.folder }, '폴더 없음'),
      ...folders.map((f) => h('option', { value: f.id, selected: item.folder === f.id }, f.name)),
      h('option', { value: '__new' }, '+ 새 폴더'),
    );
    const row = h(
      'div',
      {
        class: `ot-row ot-item${nested ? ' nested' : ''}${item.hidden || folderHidden ? ' is-hidden' : ''}${this.group.has(item.id) ? ' grouped' : ''}${this.selectedId === item.id ? ' selected' : ''}`,
        draggable: 'true',
        dataset: { id: item.id },
        ondragstart: (e: DragEvent) => {
          this.dragId = item.id;
          e.dataTransfer?.setData('text/plain', item.id);
          // Several picked drawings travel together; the picture under the pointer says how many.
          const ids = this.group.has(item.id) && this.group.size > 1 ? [...this.group] : [item.id];
          const img = h('div', { class: 'ot-drag-image' }, h('span', {}, label), ...(ids.length > 1 ? [h('span', { class: 'ot-drag-count' }, String(ids.length))] : []));
          document.body.append(img);
          e.dataTransfer?.setDragImage(img, 12, 14);
          setTimeout(() => img.remove());
          for (const id of ids) this.list.querySelector(`.ot-item[data-id="${CSS.escape(id)}"]`)?.classList.add('ot-dragging');
        },
        ondragend: () => {
          this.dragId = null;
          this.list.querySelectorAll('.ot-dragging, .drop').forEach((el) => el.classList.remove('ot-dragging', 'drop'));
          this.list.classList.remove('drop-root');
        },
      },
      (() => {
        const grip = h('span', { class: 'ot-grip', title: '끌어서 순서 바꾸기', html: GRIP_ICON, draggable: 'false' });
        grip.addEventListener('pointerdown', (e) => this.startReorder(e, row));
        return grip;
      })(),
      h('span', { class: 'ot-icon', html: tool?.icon ?? '' }),
      h('span', { class: 'ot-name', title: `${label}\nCtrl+클릭: 여러 개 고르기 · Shift+클릭: 범위 고르기`, onclick: (e: MouseEvent) => this.pick(item.id, e) }, label),
      h('button', { class: 'ot-btn', title: '설정', 'aria-label': '설정', html: svg('<path d="M10.33 4.32c.43-1.76 2.92-1.76 3.35 0a1.72 1.72 0 0 0 2.57 1.07c1.54-.94 3.31.83 2.37 2.37a1.72 1.72 0 0 0 1.06 2.57c1.76.43 1.76 2.92 0 3.35a1.72 1.72 0 0 0-1.07 2.57c.94 1.54-.83 3.31-2.37 2.37a1.72 1.72 0 0 0-2.57 1.06c-.43 1.76-2.92 1.76-3.35 0a1.72 1.72 0 0 0-2.57-1.07c-1.54.94-3.31-.83-2.37-2.37a1.72 1.72 0 0 0-1.06-2.57c-1.76-.43-1.76-2.92 0-3.35a1.72 1.72 0 0 0 1.07-2.57c-.94-1.54.83-3.31 2.37-2.37 1 .61 2.3.07 2.57-1.06z"/><circle cx="12" cy="12" r="3"/>'), onclick: () => this.host.edit(item.id) }),
      h('span', { class: 'ot-move' }, h('span', { class: 'ot-btn', html: TREE_ICONS.move }), move),
      h('button', {
        class: `ot-btn ot-lock${item.locked ? ' on' : ''}`,
        title: item.locked ? '잠금 풀기' : '잠그기',
        'aria-label': item.locked ? '잠금 풀기' : '잠그기',
        html: item.locked ? TREE_ICONS.lock : TREE_ICONS.unlock,
        onclick: () => {
          this.host.setLocked?.(item.id, !item.locked);
          this.refresh();
        },
      }),
      h('button', {
        class: 'ot-btn',
        title: item.hidden ? '보이기' : '숨기기',
        'aria-label': item.hidden ? '보이기' : '숨기기',
        html: item.hidden ? TREE_ICONS.eyeOff : TREE_ICONS.eye,
        onclick: () => {
          this.host.setHidden(item.id, !item.hidden);
          this.refresh();
        },
      }),
      h('button', {
        class: 'ot-btn',
        title: '삭제',
        'aria-label': '삭제',
        html: TREE_ICONS.trash,
        onclick: () => {
          this.host.remove([item.id]);
          setTimeout(() => this.refresh(), 0);
        },
      }),
    );
    return row;
  }

  /**
   * Grip drag (as in the watchlist): the row slides through the list. Dropped among a folder's
   * drawings it joins that folder; among the loose ones (or on no folder) it leaves its folder.
   */
  private startReorder(e: PointerEvent, row: HTMLElement): void {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const list = this.list;
    const order = [...list.children];
    const lifted = lift([row], e);
    const auto = autoScroll((list.closest('.ot-panel') as HTMLElement | null)?.querySelector('.ot-list') as HTMLElement ?? list);
    const rows = () => [...list.children].filter((r) => r !== row && (r.classList.contains('ot-item') || r.classList.contains('ot-folder'))) as HTMLElement[];
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      lifted.move(ev);
      auto.update(ev.clientY);
      const target = rows().find((r) => {
        const box = r.getBoundingClientRect();
        return ev.clientY >= box.top && ev.clientY <= box.bottom;
      });
      if (!target) return;
      const box = target.getBoundingClientRect();
      // Above a folder row: before it; below its middle: its first drawing.
      const anchor = ev.clientY < box.top + box.height / 2 ? target : target.nextSibling;
      if (anchor === row || anchor === row.nextSibling) return;
      flip(list, () => list.insertBefore(row, anchor), new Set([row]));
      // Show where it now belongs.
      row.classList.toggle('nested', this.folderAt(row) !== undefined);
    };
    const end = (ev: PointerEvent | null) => {
      if (ev && ev.pointerId !== e.pointerId) return;
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', end);
      document.removeEventListener('pointercancel', end);
      document.removeEventListener('keydown', esc, true);
      auto.stop();
      if (ev === null) {
        flip(list, () => list.append(...order), new Set([row]));
        lifted.settle();
        setTimeout(() => this.refresh(), 200);
        return;
      }
      lifted.settle();
      const id = row.dataset.id ?? '';
      const folder = this.folderAt(row);
      const ids = [...list.querySelectorAll<HTMLElement>('.ot-item')].map((r) => r.dataset.id ?? '').filter(Boolean);
      setTimeout(() => {
        const item = this.host.items().find((i) => i.id === id);
        if (item && item.folder !== folder) this.host.setFolder(id, folder);
        this.host.reorder?.(ids);
        this.refresh();
      }, 190);
    };
    const esc = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      ev.preventDefault();
      ev.stopPropagation();
      end(null);
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
    document.addEventListener('keydown', esc, true);
  }

  /** The folder a row sits in by position: the folder above it, unless loose drawings come between. */
  private folderAt(row: HTMLElement): string | undefined {
    const folders = this.host.folders();
    // Right under a folder's own row: into that folder.
    const prevRow = row.previousElementSibling as HTMLElement | null;
    if (prevRow?.classList.contains('ot-folder')) {
      const f = folders.find((x) => x.id === prevRow.dataset.folder);
      return f && !f.collapsed ? f.id : undefined;
    }
    // Loose drawings are listed after every folder: a row below a loose one is loose.
    const next = row.nextElementSibling as HTMLElement | null;
    if (next?.classList.contains('ot-item') && !next.classList.contains('nested')) return undefined;
    for (let r = row.previousElementSibling as HTMLElement | null; r; r = r.previousElementSibling as HTMLElement | null) {
      if (r.classList.contains('ot-folder')) {
        const f = folders.find((x) => x.id === r!.dataset.folder);
        return f && !f.collapsed ? f.id : undefined;
      }
      if (r.classList.contains('ot-item')) {
        if (!r.classList.contains('nested')) return undefined;
        const prev = this.host.items().find((i) => i.id === r!.dataset.id);
        return prev?.folder;
      }
    }
    return undefined;
  }

  private updateFolder(id: string, patch: Partial<DrawingFolder>): void {
    this.host.setFolders(this.host.folders().map((f) => (f.id === id ? { ...f, ...patch } : f)));
    this.refresh();
  }

  /** A new folder; the given drawings (the picked ones, from the header button) go into it. */
  private async addFolder(moveIds: string[] = []): Promise<void> {
    const folders = this.host.folders();
    const name = await promptText('새 폴더 이름', `Group ${folders.length + 1}`);
    if (!name) {
      this.refresh();
      return;
    }
    const folder: DrawingFolder = { id: newId(), name: name.trim() || `Group ${folders.length + 1}` };
    this.host.setFolders([...folders, folder]);
    for (const id of moveIds) this.host.setFolder(id, folder.id);
    this.refresh();
  }

  private async renameFolder(f: DrawingFolder): Promise<void> {
    const name = await promptText('폴더 이름 바꾸기', f.name);
    if (!name || !name.trim()) return;
    this.updateFolder(f.id, { name: name.trim() });
  }

  private deleteFolder(f: DrawingFolder): void {
    const children = this.host.items().filter((i) => i.folder === f.id);
    if (children.length > 0) {
      const all = window.confirm(`"${f.name}" 폴더 안의 드로잉 ${children.length}개도 함께 지울까요?\n취소를 누르면 폴더만 지우고 드로잉은 남깁니다.`);
      if (all) this.host.remove(children.map((c) => c.id));
      else for (const c of children) this.host.setFolder(c.id, undefined);
    }
    this.host.setFolders(this.host.folders().filter((x) => x.id !== f.id));
    setTimeout(() => this.refresh(), 0);
  }

  private toggleAll(): void {
    // Like TradingView: if anything is hidden, show everything; if all are shown, hide everything.
    const items = this.host.items();
    const hideAll = items.every((i) => !i.hidden);
    for (const i of items) this.host.setHidden(i.id, hideAll);
    this.refresh();
  }
}
