import { computeChange } from '../data/tickers';
import type { SymbolMeta } from '../data/types';
import { h, ICONS, isTypingTarget } from '../ui/dom';
import { topModal } from '../ui/modal';
import type { WatchlistController } from './controller';
import { direction, formatChange, formatPercent, formatPrice } from './format';
import { itemKey, MAX_ITEMS, type WatchItem, type WatchSection } from './store';
import { promptText } from '../ui/modal';
import './watchlist.css';
import { attachMemoTip, createNotesSection } from '../notes';
import { autoScroll, flip, lift } from '../ui/dragFx';

export const LIST_ICON =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1" fill="currentColor"/><circle cx="4.5" cy="12" r="1" fill="currentColor"/><circle cx="4.5" cy="18" r="1" fill="currentColor"/></svg>';
const PLUS_ICON =
  '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
const GRIP_ICON =
  '<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/></svg>';

/** Below this width the panel floats over the charts instead of taking a column. */
const NARROW = '(max-width: 900px)';

export interface WatchlistPanelOptions {
  controller: WatchlistController;
  /** Source and symbol of the focused chart pane. */
  current: () => WatchItem;
  /** Loads a row into the focused pane. */
  load: (item: WatchItem) => void;
  /** Opens symbol search; the pick is added to the watchlist. */
  search: () => void;
  sourceName: (id: string) => string;
  /** Name shown instead of the code (Korean stocks), with the line under it. */
  label?: (item: { source: string; symbol: string }) => { name: string; sub: string } | null;
  /** Tick size of a symbol when its source's symbol list is cached. */
  precision: (item: WatchItem) => number | undefined;
  toast: (message: string, kind?: 'info' | 'error') => void;
}

interface RowCells {
  row: HTMLElement;
  last: HTMLElement;
  pct: HTMLElement;
  abs: HTMLElement;
  price: number | null;
}

const NOTES: Record<string, string> = {
  '24h': '코인: 최근 체결가와 24시간 변동, 실시간 갱신',
  prev_close: '주식·외환: 전일 종가 대비 변동. 무료 플랜에서는 몇 분마다 갱신되고, 차트에 띄운 종목은 실시간입니다.',
  prev_bar: 'CSV: 불러온 데이터의 마지막 종가를 직전 봉과 비교',
};

const CHEVRON = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
const SECTION_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h10M4 17h7"/><path d="M18 14v6M15 17h6"/></svg>';

const newSectionId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

const EXPORT_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5"/><path d="M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/></svg>';
const IMPORT_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/></svg>';

/**
 * TradingView-style flags: a coloured ribbon on the left edge of a row marks the important symbols.
 * Click puts the red flag on or takes it off; right-click picks another colour.
 */
const FLAG_KEY = 'scandle.wl.flags';
const VIEW_KEY = 'scandle.wl.view';
const VIEW_LIST_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg>';
const VIEW_CARDS_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/></svg>';
const FLAG_COLORS = ['#f23645', '#ff9800', '#ffeb3b', '#089981', '#2962ff', '#9c27b0'];
const FLAG_NAMES = ['빨강', '주황', '노랑', '초록', '파랑', '보라'];
function readFlags(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(FLAG_KEY) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}
function setFlag(key: string, color: string | null): void {
  const flags = readFlags();
  if (color) flags[key] = color;
  else delete flags[key];
  try {
    localStorage.setItem(FLAG_KEY, JSON.stringify(flags));
  } catch {
    /* storage full */
  }
}
function flagButton(item: WatchItem): HTMLElement {
  const key = itemKey(item);
  const btn = h('button', { class: 'wl-flag', type: 'button', title: '깃발: 클릭으로 달기/떼기, 우클릭으로 색 고르기', 'aria-label': '깃발' });
  const paint = () => {
    const c = readFlags()[key];
    btn.classList.toggle('on', !!c);
    btn.style.setProperty('--flag', c ?? '#787b86');
  };
  paint();
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    setFlag(key, readFlags()[key] ? null : FLAG_COLORS[0]);
    paint();
  });
  btn.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    document.querySelector('.wl-flag-menu')?.remove();
    const menu = h('div', { class: 'wl-flag-menu' },
      ...FLAG_COLORS.map((c) => h('button', { class: 'wl-flag-pick', style: `background:${c}`, title: c, onclick: () => { setFlag(key, c); paint(); menu.remove(); } })),
      h('button', { class: 'wl-flag-pick none', title: '떼기', onclick: () => { setFlag(key, null); paint(); menu.remove(); } }, '×'),
    );
    menu.style.left = `${e.clientX}px`;
    menu.style.top = `${e.clientY}px`;
    document.body.append(menu);
    const close = (ev: Event) => {
      if (!menu.contains(ev.target as Node)) {
        menu.remove();
        document.removeEventListener('pointerdown', close, true);
      }
    };
    document.addEventListener('pointerdown', close, true);
  });
  return btn;
}

/** The watchlist column on the right of the charts, and its topbar button. */
export function createWatchlistPanel(options: WatchlistPanelOptions) {
  const { controller } = options;
  const list = h('ol', { class: 'wl-list', 'aria-label': '관심종목 목록' });
  const empty = h('p', { class: 'wl-empty muted' }, '종목이 없습니다. + 버튼으로 지금 차트의 종목을 추가하거나, 검색 버튼으로 찾아 추가하세요.');
  const detail = h('div', { class: 'wl-detail' });
  const noteSection = createNotesSection();
  // Symbol details and notes sit in a bottom part whose height the user drags from the line above it.
  const SPLIT_KEY = 'scandle.wl.split';
  const bottom = h('div', { class: 'wl-bottom' }, detail, noteSection.el);
  const applySplit = (px: number | null) => {
    if (px === null) {
      bottom.style.height = '';
      bottom.classList.remove('sized');
      return;
    }
    bottom.style.height = `${px}px`;
    bottom.classList.add('sized');
  };
  const savedSplit = Number(localStorage.getItem(SPLIT_KEY));
  applySplit(savedSplit > 0 ? savedSplit : null);
  const splitter = h('div', { class: 'wl-splitter', title: '위아래로 끌어 관심종목과 아래 칸의 크기 조절 (더블클릭: 원래대로)', role: 'separator', 'aria-orientation': 'horizontal' });
  splitter.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    splitter.setPointerCapture(e.pointerId);
    const startY = e.clientY;
    const startH = bottom.getBoundingClientRect().height;
    const max = () => root.getBoundingClientRect().height - 140;
    const move = (ev: PointerEvent) => applySplit(Math.max(60, Math.min(max(), startH - (ev.clientY - startY))));
    const up = () => {
      splitter.removeEventListener('pointermove', move);
      splitter.removeEventListener('pointerup', up);
      localStorage.setItem(SPLIT_KEY, String(Math.round(bottom.getBoundingClientRect().height)));
    };
    splitter.addEventListener('pointermove', move);
    splitter.addEventListener('pointerup', up);
  });
  splitter.addEventListener('dblclick', () => {
    localStorage.removeItem(SPLIT_KEY);
    applySplit(null);
  });
  const notes = h('div', { class: 'wl-notes muted' });
  const addCurrent = h('button', {
    class: 'icon-btn tiny',
    title: '지금 차트 종목 추가',
    'aria-label': '지금 차트 종목 추가',
    html: PLUS_ICON,
    onclick: () => {
      const item = options.current();
      if (controller.add(item)) options.toast(`${item.symbol}을(를) 관심종목에 추가했습니다`);
      else if (controller.items().length >= MAX_ITEMS) options.toast(`관심종목은 ${MAX_ITEMS}개까지 넣을 수 있습니다`, 'error');
      else options.toast(`${item.symbol}은(는) 이미 관심종목에 있습니다`);
    },
  });
  const exportList = () => {
    const data = { app: 's.candle', kind: 'watchlist', exportedAt: new Date().toISOString(), ...controller.exportConfig() };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `관심종목-${new Date().toISOString().slice(0, 10)}.json` }) as HTMLAnchorElement;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const importList = () => {
    const input = h('input', { type: 'file', accept: '.json,application/json' }) as HTMLInputElement;
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const raw = JSON.parse(await file.text());
        if (!window.confirm(`지금 관심종목을 '${file.name}'의 목록으로 바꿉니다. 계속할까요?`)) return;
        const n = controller.importConfig(raw);
        if (n > 0) options.toast(`관심종목 ${n}개를 불러왔습니다`);
        else options.toast('불러올 종목이 없습니다', 'error');
      } catch {
        options.toast('관심종목 파일을 읽지 못했습니다', 'error');
      }
    });
    input.click();
  };
  // Phones: remove buttons, grips, flags to set and the file buttons only show while editing.
  const editBtn = h('button', { class: 'wl-edit', type: 'button', 'aria-pressed': 'false' }, '편집');
  // 목록 ↔ 카드: the cards gather the flagged symbols with their price and change.
  let cardsView = localStorage.getItem(VIEW_KEY) === 'cards';
  // A two-way switch (전체 목록 | 리본 모아보기) whose highlight slides between the two.
  const segList = h('button', { type: 'button', class: 'wl-seg-btn', title: '전체 목록', 'aria-label': '전체 목록', html: VIEW_LIST_ICON });
  const segCards = h('button', { type: 'button', class: 'wl-seg-btn', title: '리본 단 종목 모아보기', 'aria-label': '리본 단 종목 모아보기', html: VIEW_CARDS_ICON });
  const viewBtn = h('div', { class: 'wl-seg', role: 'group', 'aria-label': '보기' }, segList, segCards);
  const cardsEl = h('div', { class: 'wl-cards' });
  const paintViewBtn = (on = cardsView) => {
    viewBtn.classList.toggle('cards', on);
    segList.classList.toggle('on', !on);
    segCards.classList.toggle('on', on);
    segList.setAttribute('aria-pressed', String(!on));
    segCards.setAttribute('aria-pressed', String(on));
  };
  paintViewBtn();
  const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  /**
   * Switches the view with motion: the rows without a ribbon fold away, and each ribbon row slides
   * and reshapes into its card (and back), as in the list ↔ grid switch of the reference video.
   */
  const switchView = (next: boolean) => {
    if (next === cardsView) return;
    const flags = readFlags();
    const from = new Map<string, DOMRect>();
    if (!cardsView) {
      for (const row of list.querySelectorAll<HTMLElement>('.wl-row')) if (row.dataset.key && flags[row.dataset.key]) from.set(row.dataset.key, row.getBoundingClientRect());
    } else {
      for (const [key, c] of cardCells) from.set(key, c.card.getBoundingClientRect());
    }
    const apply = () => {
      cardsView = next;
      try {
        localStorage.setItem(VIEW_KEY, cardsView ? 'cards' : 'list');
      } catch {
        /* storage unavailable */
      }
      list.querySelectorAll('.wl-fold-out').forEach((el) => el.classList.remove('wl-fold-out'));
      cardsKey = '';
      refresh();
      if (reduceMotion()) return;
      const targets: Array<[string, HTMLElement]> = cardsView
        ? [...cardCells].map(([k, c]) => [k, c.card])
        : [...list.querySelectorAll<HTMLElement>('.wl-row, .wl-section')].map((el) => [el.dataset.key ?? '', el]);
      for (const [key, el] of targets) {
        const a = from.get(key);
        if (!a) {
          // Rows coming back (no ribbon) and section headers fade in.
          if (!cardsView) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
          continue;
        }
        const b = el.getBoundingClientRect();
        if (!b.width || !b.height) continue;
        el.style.animation = 'none';
        el.animate(
          [
            { transformOrigin: '0 0', transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${a.height / b.height})` },
            { transformOrigin: '0 0', transform: 'none' },
          ],
          { duration: 300, easing: 'cubic-bezier(.2,.8,.2,1)' },
        );
      }
    };
    paintViewBtn(next);
    // Into the cards: the other rows fold away first.
    const others = !cardsView && !reduceMotion() ? [...list.querySelectorAll<HTMLElement>('.wl-row, .wl-section')].filter((r) => !(r.dataset.key && flags[r.dataset.key])) : [];
    if (others.length) {
      for (const r of others) r.classList.add('wl-fold-out');
      setTimeout(apply, 150);
    } else apply();
  };
  segList.addEventListener('click', () => switchView(false));
  segCards.addEventListener('click', () => switchView(true));
  editBtn.addEventListener('click', () => {
    const on = !root.classList.contains('wl-editing');
    root.classList.toggle('wl-editing', on);
    editBtn.setAttribute('aria-pressed', String(on));
    editBtn.textContent = on ? '완료' : '편집';
  });
  const root = h(
    'aside',
    { class: 'wl-panel', 'aria-label': '관심종목', hidden: !controller.open },
    h(
      'div',
      { class: 'wl-head' },
      h('span', { class: 'wl-title' }, '관심종목'),
      addCurrent,
      h('button', { class: 'icon-btn tiny', title: '섹션 추가', 'aria-label': '섹션 추가', html: SECTION_ICON, onclick: () => void addSection() }),
      h('button', { class: 'icon-btn tiny', title: '추가할 종목 검색', 'aria-label': '추가할 종목 검색', html: ICONS.search, onclick: () => options.search() }),
      h('button', { class: 'icon-btn tiny', title: '관심종목 파일로 내보내기 (기록·백업)', 'aria-label': '관심종목 내보내기', html: EXPORT_ICON, onclick: () => exportList() }),
      h('button', { class: 'icon-btn tiny', title: '관심종목 파일 불러오기 (지금 목록을 바꿉니다)', 'aria-label': '관심종목 불러오기', html: IMPORT_ICON, onclick: () => importList() }),
      viewBtn,
      editBtn,
      h('button', { class: 'icon-btn tiny', title: '관심종목 숨기기 (Alt+W)', 'aria-label': '관심종목 숨기기', html: ICONS.close, onclick: () => controller.setOpen(false) }),
    ),
    h('div', { class: 'wl-cols muted' }, h('span', {}, '심볼'), h('span', {}, '현재가'), h('span', { title: '목록 아래 설명 참고' }, '변동')),
    h('div', { class: 'wl-scroll' }, list, empty, notes, cardsEl),
    splitter,
    bottom,
  );
  // Sticky section headers (reference #8): the header of the section being scrolled through stays
  // at the top; a shadow shows while it sits over rows.
  const scroller = root.querySelector('.wl-scroll') as HTMLElement;
  const markStuck = () => {
    const top = scroller.getBoundingClientRect().top;
    for (const sec of list.querySelectorAll<HTMLElement>('.wl-section')) sec.classList.toggle('stuck', scroller.scrollTop > 0 && Math.abs(sec.getBoundingClientRect().top - top) < 1);
  };
  scroller.addEventListener('scroll', markStuck, { passive: true });

  // The panel's width: drag its left edge; double-click puts it back.
  const WIDTH_KEY = 'scandle.wl.width';
  const setWidth = (px: number | null) => {
    if (px === null) root.style.removeProperty('--wl-width');
    else root.style.setProperty('--wl-width', `${px}px`);
    window.dispatchEvent(new Event('resize'));
  };
  const savedWidth = Number(localStorage.getItem(WIDTH_KEY));
  if (savedWidth > 0) root.style.setProperty('--wl-width', `${savedWidth}px`);
  const widthHandle = h('div', { class: 'wl-width-handle', title: '좌우로 끌어 관심종목 너비 조절 (더블클릭: 원래대로)', role: 'separator', 'aria-orientation': 'vertical' });
  widthHandle.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    widthHandle.setPointerCapture(e.pointerId);
    widthHandle.classList.add('dragging');
    const startX = e.clientX;
    const startW = root.getBoundingClientRect().width;
    const move = (ev: PointerEvent) => setWidth(Math.round(Math.max(200, Math.min(window.innerWidth * 0.6, startW - (ev.clientX - startX)))));
    const up = () => {
      widthHandle.classList.remove('dragging');
      widthHandle.removeEventListener('pointermove', move);
      widthHandle.removeEventListener('pointerup', up);
      localStorage.setItem(WIDTH_KEY, String(Math.round(root.getBoundingClientRect().width)));
    };
    widthHandle.addEventListener('pointermove', move);
    widthHandle.addEventListener('pointerup', up);
  });
  widthHandle.addEventListener('dblclick', () => {
    localStorage.removeItem(WIDTH_KEY);
    setWidth(null);
  });
  root.append(widthHandle);
  const button = h(
    'button',
    { class: 'tb-btn wl-toggle', title: '관심종목 (Alt+W)', 'aria-pressed': String(controller.open), onclick: () => controller.setOpen(!controller.open) },
    h('span', { html: LIST_ICON }),
    h('span', { class: 'tb-label' }, '관심종목'),
  );

  // On phones the topbar is wider than the screen, so the drawing toolbar gets a toggle too.
  const drawbarButton = h('button', {
    class: 'tool-btn wl-drawbar-btn',
    title: '관심종목 (Alt+W)',
    'aria-label': '관심종목',
    html: LIST_ICON,
    onclick: () => controller.setOpen(!controller.open),
  });

  let cells = new Map<string, RowCells>();
  let listKey = '';

  /**
   * Long press on a row (phones; right-click on a computer): a small floating menu on the row with
   * 깃발 on/off, its colour, and 삭제. The press does not also open the symbol.
   */
  let swallowClick = false;
  const openActions = (item: WatchItem, row: HTMLElement) => {
    document.querySelector('.wl-actions')?.remove();
    const key = itemKey(item);
    const flagged = !!readFlags()[key];
    const repaint = () => {
      listKey = '';
      cardsKey = '';
      refresh();
    };
    const close = () => {
      menu.classList.add('closing');
      setTimeout(() => menu.remove(), 120);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', esc, true);
      row.classList.remove('wl-pressed');
    };
    const menu = h(
      'div',
      { class: 'wl-actions', role: 'menu' },
      h('button', { class: 'wl-act', type: 'button', role: 'menuitem', onclick: () => { setFlag(key, flagged ? null : FLAG_COLORS[0]); close(); repaint(); } },
        h('span', { class: `wl-act-flag${flagged ? ' on' : ''}` }), flagged ? '깃발 떼기' : '깃발 달기'),
      h('div', { class: 'wl-act-colors' },
        ...FLAG_COLORS.map((c) => h('button', { class: 'wl-flag-pick', type: 'button', style: `background:${c}`, 'aria-label': `깃발 색 ${c}`, onclick: () => { setFlag(key, c); close(); repaint(); } })),
      ),
      h('button', { class: 'wl-act danger', type: 'button', role: 'menuitem', onclick: () => { close(); controller.remove(item); } }, '관심종목에서 삭제'),
    );
    document.body.append(menu);
    row.classList.add('wl-pressed');
    // Under the row, or above it when there is no room below.
    const r = row.getBoundingClientRect();
    const m = menu.getBoundingClientRect();
    const left = Math.max(8, Math.min(window.innerWidth - m.width - 8, r.left + 12));
    const below = r.bottom + 4 + m.height < window.innerHeight - 8;
    menu.style.left = `${left}px`;
    menu.style.top = `${below ? r.bottom + 4 : Math.max(8, r.top - m.height - 4)}px`;
    menu.style.transformOrigin = below ? 'top left' : 'bottom left';
    const outside = (ev: Event) => {
      if (!menu.contains(ev.target as Node)) close();
    };
    const esc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') close();
    };
    setTimeout(() => document.addEventListener('pointerdown', outside, true));
    document.addEventListener('keydown', esc, true);
  };
  const attachLongPress = (row: HTMLElement, item: WatchItem) => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let x0 = 0;
    let y0 = 0;
    const cancel = () => {
      if (timer) clearTimeout(timer);
      timer = null;
    };
    row.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || (e.target as HTMLElement).closest('.wl-grip, .wl-x, .wl-flag')) return;
      x0 = e.clientX;
      y0 = e.clientY;
      cancel();
      timer = setTimeout(() => {
        timer = null;
        swallowClick = true;
        navigator.vibrate?.(10);
        openActions(item, row);
      }, 480);
    });
    row.addEventListener('pointermove', (e) => {
      if (timer && Math.hypot(e.clientX - x0, e.clientY - y0) > 8) cancel();
    });
    row.addEventListener('pointerup', cancel);
    row.addEventListener('pointercancel', cancel);
    row.addEventListener('contextmenu', (e) => {
      if ((e.target as HTMLElement).closest('.wl-flag')) return;
      e.preventDefault();
      // A touch long press has already opened it.
      if (!swallowClick && !row.classList.contains('wl-pressed')) openActions(item, row);
    });
  };

  const loadRow = (item: WatchItem) => {
    if (swallowClick) {
      swallowClick = false;
      return;
    }
    options.load(item);
    // The panel covers the charts on narrow screens; get it out of the way.
    if (window.matchMedia?.(NARROW).matches) controller.setOpen(false);
  };

  const buildRow = (item: WatchItem, index: number): RowCells => {
    const last = h('span', { class: 'wl-last' });
    const pct = h('span', { class: 'wl-pct' });
    const abs = h('span', { class: 'wl-abs' });
    const grip = h('span', { class: 'wl-grip', title: '끌어서 순서 바꾸기', html: GRIP_ICON });
    const row = h(
      'li',
      {
        class: 'wl-row',
        dataset: { key: itemKey(item) },
        // The whole row loads the symbol; the name button is the keyboard and screen reader target.
        onclick: (e: MouseEvent) => {
          if ((e.target as HTMLElement).closest('.wl-x, .wl-grip, .wl-flag')) return;
          loadRow(item);
        },
        onkeydown: (e: KeyboardEvent) => {
          if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
            e.preventDefault();
            const to = index + (e.key === 'ArrowUp' ? -1 : 1);
            if (to < 0 || to >= controller.items().length) return;
            controller.move(index, to);
            refresh();
            list.querySelector<HTMLElement>(`[data-key="${CSS.escape(itemKey(item))}"] .wl-name`)?.focus();
          } else if ((e.key === 'Delete' || e.key === 'Backspace') && !(e.target as HTMLElement).closest('.wl-x')) {
            e.preventDefault();
            e.stopPropagation();
            controller.remove(item);
          }
        },
      },
      grip,
      h(
        'button',
        {
          class: 'wl-name',
          type: 'button',
          title: `${item.symbol} 열기. Alt+↑/↓로 순서 이동, Delete로 삭제`,
        },
        h('span', { class: 'wl-sym' }, options.label?.(item)?.name ?? item.symbol),
        h('span', { class: 'wl-src muted' }, options.label?.(item)?.sub ?? options.sourceName(item.source)),
      ),
      last,
      h('span', { class: 'wl-chg' }, pct, abs),
      h('button', {
        class: 'wl-x',
        title: `${item.symbol} 삭제`,
        'aria-label': `${item.symbol} 삭제`,
        html: ICONS.close,
        onclick: () => controller.remove(item),
      }),
    );
    grip.addEventListener('pointerdown', (e) => startDrag(e, row, index));
    attachLongPress(row, item);
    attachMemoTip(row, item.source, item.symbol);
    row.prepend(flagButton(item));
    return { row, last, pct, abs, price: null };
  };

  /**
   * Pointer drag on the grip: the row moves through the list as the pointer passes other rows.
   * Moving the row in the DOM drops pointer capture, so the listeners sit on the document.
   */
  const startDrag = (e: PointerEvent, row: HTMLElement, from: number) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const fx = beginDragFx([row], e);
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      fx.move(ev);
      const rows = [...list.children] as HTMLElement[];
      const target = rows.find((r) => {
        if (r === row) return false;
        const box = r.getBoundingClientRect();
        return ev.clientY >= box.top && ev.clientY <= box.bottom;
      });
      if (!target) return;
      const box = target.getBoundingClientRect();
      const anchor = ev.clientY < box.top + box.height / 2 ? target : target.nextSibling;
      if (anchor === row || anchor === row.nextSibling) return;
      flip(list, () => list.insertBefore(row, anchor), new Set([row]));
    };
    const end = (ev: PointerEvent | null) => {
      if (ev && ev.pointerId !== e.pointerId) return;
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', end);
      document.removeEventListener('pointercancel', end);
      document.removeEventListener('keydown', esc, true);
      void from;
      if (ev === null) {
        fx.cancel();
        return;
      }
      fx.settle();
      applyDomOrder();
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
  };

  /**
   * Lift, placeholder, auto-scroll and Esc for a drag in the list. cancel() puts every row back where
   * it was before the drag began, sliding, and lets the floating copy return there.
   */
  const beginDragFx = (els: HTMLElement[], e: PointerEvent) => {
    const order = [...list.children];
    const lifted = lift(els, e);
    const scroller = (list.closest('.wl-scroll') as HTMLElement | null) ?? list;
    const auto = autoScroll(scroller);
    return {
      move(ev: PointerEvent) {
        lifted.move(ev);
        auto.update(ev.clientY);
      },
      settle() {
        auto.stop();
        lifted.settle();
      },
      cancel() {
        auto.stop();
        flip(list, () => list.append(...order), new Set(els));
        lifted.settle();
      },
    };
  };

  const layoutKey = () =>
    controller
      .items()
      .map((i) => `${itemKey(i)}@${i.section ?? ''}`)
      .join('|') +
    '#' +
    controller
      .sections()
      .map((sec) => `${sec.id}:${sec.name}:${sec.collapsed ? 1 : 0}`)
      .join('|');

  /** Reads order and section membership from the list as it now stands (after a drag). */
  const applyDomOrder = () => {
    const items = controller.items();
    const byKey = new Map(items.map((i) => [itemKey(i), i]));
    const out: WatchItem[] = [];
    let section: string | undefined;
    for (const el of [...list.children] as HTMLElement[]) {
      if (el.dataset.section !== undefined) {
        section = el.dataset.section || undefined;
        // Rows of a collapsed section are not on screen; keep them where they were.
        if (el.dataset.collapsed === '1') for (const i of items) if (i.section === section) out.push({ ...i });
        continue;
      }
      const item = el.dataset.key ? byKey.get(el.dataset.key) : undefined;
      if (item) out.push({ source: item.source, symbol: item.symbol, section });
    }
    controller.setLayout(out);
  };

  const updateSections = (fn: (sections: WatchSection[]) => WatchSection[]) => controller.setLayout(controller.items(), fn(controller.sections()));

  const addSection = async () => {
    const name = await promptText('새 섹션 이름', `섹션 ${controller.sections().length + 1}`);
    if (!name || !name.trim()) return;
    updateSections((secs) => [...secs, { id: newSectionId(), name: name.trim() }]);
    if (!controller.open) controller.setOpen(true);
  };

  /** Drags a section with its rows; the new section order is saved on release. */
  const startSectionDrag = (e: PointerEvent, header: HTMLElement) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const groupOf = (head: HTMLElement): HTMLElement[] => {
      const out = [head];
      let n = head.nextElementSibling as HTMLElement | null;
      while (n && n.dataset.section === undefined) {
        out.push(n);
        n = n.nextElementSibling as HTMLElement | null;
      }
      return out;
    };
    const group = groupOf(header);
    const fx = beginDragFx(group, e);
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      fx.move(ev);
      const heads = ([...list.children] as HTMLElement[]).filter((r) => r.dataset.section !== undefined && r !== header);
      for (const head of heads) {
        const g = groupOf(head);
        const top = g[0].getBoundingClientRect().top;
        const bottom = g[g.length - 1].getBoundingClientRect().bottom;
        if (ev.clientY < top || ev.clientY > bottom) continue;
        const before = ev.clientY < (top + bottom) / 2;
        const anchor = before ? g[0] : (g[g.length - 1].nextSibling as HTMLElement | null);
        if (anchor === group[0] || anchor === group[group.length - 1].nextSibling) break;
        flip(list, () => {
          for (const el of group) list.insertBefore(el, anchor);
        }, new Set(group));
        break;
      }
    };
    const end = (ev: PointerEvent | null) => {
      if (ev && ev.pointerId !== e.pointerId) return;
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', end);
      document.removeEventListener('pointercancel', end);
      document.removeEventListener('keydown', esc, true);
      if (ev === null) {
        fx.cancel();
        return;
      }
      fx.settle();
      const order = ([...list.children] as HTMLElement[]).map((r) => r.dataset.section).filter((id): id is string => !!id);
      const secs = controller.sections();
      controller.setLayout(controller.items(), order.map((id) => secs.find((x) => x.id === id)).filter((x): x is WatchSection => !!x));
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
  };

  const sectionHeader = (sec: WatchSection, count: number): HTMLElement => {
    const grip = h('span', { class: 'wl-grip wl-sec-grip', title: '끌어서 섹션 순서 바꾸기', 'aria-hidden': 'true', html: GRIP_ICON });
    const li = h(
      'li',
      { class: `wl-section${sec.collapsed ? ' collapsed' : ''}`, dataset: { section: sec.id, collapsed: sec.collapsed ? '1' : '0' } },
      grip,
      h('button', {
        class: 'wl-sec-toggle',
        title: sec.collapsed ? '펼치기' : '접기',
        'aria-label': sec.collapsed ? '펼치기' : '접기',
        html: CHEVRON,
        onclick: () => updateSections((secs) => secs.map((x) => (x.id === sec.id ? { ...x, collapsed: !x.collapsed } : x))),
      }),
      h(
        'span',
        {
          class: 'wl-sec-name',
          title: '더블클릭으로 이름 바꾸기',
          ondblclick: async () => {
            const name = await promptText('섹션 이름 바꾸기', sec.name);
            if (name && name.trim()) updateSections((secs) => secs.map((x) => (x.id === sec.id ? { ...x, name: name.trim() } : x)));
          },
        },
        sec.name,
      ),
      h('span', { class: 'wl-sec-count muted' }, String(count)),
      h('button', {
        class: 'wl-x',
        title: '섹션 삭제 (종목은 목록 위로 옮겨집니다)',
        'aria-label': '섹션 삭제',
        html: ICONS.close,
        onclick: () => {
          if (!window.confirm(`"${sec.name}" 섹션을 지울까요? 안에 있던 종목은 목록 맨 위로 옮겨집니다.`)) return;
          controller.setLayout(
            controller.items().map((i) => (i.section === sec.id ? { source: i.source, symbol: i.symbol } : i)),
            controller.sections().filter((x) => x.id !== sec.id),
          );
        },
      }),
    );
    grip.addEventListener('pointerdown', (e) => startSectionDrag(e, li));
    return li;
  };

  const renderList = () => {
    const items = controller.items();
    const sections = controller.sections();
    listKey = layoutKey();
    const indexOf = new Map(items.map((item, i) => [itemKey(item), i]));
    cells = new Map(items.map((item) => [itemKey(item), buildRow(item, indexOf.get(itemKey(item)) ?? 0)]));
    const known = new Set(sections.map((sec) => sec.id));
    const nodes: HTMLElement[] = [];
    for (const item of items) if (!item.section || !known.has(item.section)) nodes.push(cells.get(itemKey(item))!.row);
    for (const sec of sections) {
      const members = items.filter((i) => i.section === sec.id);
      nodes.push(sectionHeader(sec, members.length));
      if (!sec.collapsed) for (const item of members) nodes.push(cells.get(itemKey(item))!.row);
    }
    list.replaceChildren(...nodes);
    empty.hidden = items.length > 0;
    const bases = new Set(items.map((i) => controller.basisFor(i.source)));
    notes.replaceChildren(...['24h', 'prev_close', 'prev_bar'].filter((b) => bases.has(b as never)).map((b) => h('p', {}, NOTES[b])));
  };

  const renderQuotes = () => {
    const current = options.current();
    for (const item of controller.items()) {
      const c = cells.get(itemKey(item));
      if (!c) continue;
      const q = controller.quote(item);
      const precision = options.precision(item);
      const change = q.price !== null && q.reference !== null ? computeChange(q.price, q.reference) : null;
      c.row.classList.toggle('wl-active', item.source === current.source && item.symbol === current.symbol);
      if (q.status === 'no-key' || (q.status === 'error' && q.price === null)) {
        c.last.textContent = q.status === 'no-key' ? '키 필요' : '오류';
        c.last.className = 'wl-last muted';
        c.last.title = q.error ?? '';
        c.pct.textContent = '';
        c.abs.textContent = '';
        continue;
      }
      const text = q.price === null ? '...' : formatPrice(q.price, precision);
      const tick = c.price !== null && q.price !== null && q.price !== c.price ? (q.price > c.price ? ' tick-up' : ' tick-down') : '';
      c.last.textContent = text;
      c.last.className = `wl-last${tick}${q.status === 'paused' ? ' muted' : ''}`;
      c.last.title = q.time ? `${q.status === 'chart' ? '차트 기준, ' : ''}${new Date(q.time).toLocaleTimeString()} 갱신` : '';
      if (tick) setTimeout(() => c.last.classList.remove('tick-up', 'tick-down'), 600);
      c.price = q.price;
      const dir = direction(change?.change ?? null);
      c.pct.textContent = formatPercent(change?.percent ?? null);
      c.pct.className = `wl-pct ${dir}`;
      c.abs.textContent = formatChange(change?.change ?? null, precision);
      c.abs.className = `wl-abs ${dir}`;
      c.pct.title = q.basis === '24h' ? '최근 24시간 변동' : q.basis === 'prev_close' ? '전일 종가 대비 변동' : '직전 봉 대비 변동';
    }
  };

  // Tickers can arrive many times a second; paint at most a few times a second.
  let paintTimer: ReturnType<typeof setTimeout> | null = null;
  const schedulePaint = () => {
    if (paintTimer) return;
    paintTimer = setTimeout(() => {
      paintTimer = null;
      refresh();
    }, 200);
  };

  /** Card view: the flagged symbols, in list order. */
  let cardsKey = '';
  let cardCells = new Map<string, { card: HTMLElement; last: HTMLElement; pct: HTMLElement; abs: HTMLElement }>();
  const flaggedItems = () => {
    const flags = readFlags();
    return controller.items().filter((i) => flags[itemKey(i)]);
  };
  const renderCards = () => {
    // Grouped by flag colour, in the palette's order (빨강 first); list order inside a group.
    const flags = readFlags();
    const rank = (c: string) => {
      const i = FLAG_COLORS.indexOf(c);
      return i < 0 ? FLAG_COLORS.length : i;
    };
    const items = flaggedItems()
      .map((item, i) => ({ item, i, color: flags[itemKey(item)] }))
      .sort((a, b) => rank(a.color) - rank(b.color) || a.i - b.i)
      .map((x) => x.item);
    const key = items.map((i) => `${itemKey(i)}=${flags[itemKey(i)]}`).join('|');
    if (key !== cardsKey) {
      cardsKey = key;
      cardCells = new Map();
      const cards = items.map((item) => {
        const last = h('span', { class: 'wl-c-last' });
        const pct = h('span', { class: 'wl-c-pct' });
        const abs = h('span', { class: 'wl-c-abs' });
        const label = options.label?.(item);
        const card = h(
          'button',
          { class: 'wl-card', type: 'button', title: `${item.symbol} 차트 열기`, dataset: { key: itemKey(item) }, onclick: () => loadRow(item) },
          h('div', { class: 'wl-c-sym' }, label?.name ?? item.symbol),
          h('div', { class: 'wl-c-src muted' }, label?.sub ?? options.sourceName(item.source)),
          last,
          h('div', { class: 'wl-c-chg' }, pct, abs),
        );
        card.style.setProperty('--flag', flags[itemKey(item)]);
        cardCells.set(itemKey(item), { card, last, pct, abs });
        attachLongPress(card, item);
        return card;
      });
      // A heading before each colour's cards.
      const withHeads: HTMLElement[] = [];
      items.forEach((item, i) => {
        const c = flags[itemKey(item)];
        if (i === 0 || flags[itemKey(items[i - 1])] !== c) {
          const n = items.filter((x) => flags[itemKey(x)] === c).length;
          withHeads.push(
            h('div', { class: 'wl-cards-head' }, h('span', { class: 'wl-act-flag on', style: `background:${c}` }), h('span', {}, FLAG_NAMES[rank(c)] ?? '깃발'), h('span', { class: 'muted' }, String(n))),
          );
        }
        withHeads.push(cards[i]);
      });
      cardsEl.replaceChildren(
        ...(cards.length
          ? withHeads
          : [h('p', { class: 'wl-empty muted' }, '리본을 단 종목이 없습니다. 목록 보기에서 종목 왼쪽의 리본을 눌러 표시하면 여기에 모입니다.')]),
      );
    }
    const current = options.current();
    for (const item of items) {
      const c = cardCells.get(itemKey(item));
      if (!c) continue;
      const q = controller.quote(item);
      const precision = options.precision(item);
      const change = q.price !== null && q.reference !== null ? computeChange(q.price, q.reference) : null;
      const dir = direction(change?.change ?? null);
      c.card.classList.toggle('wl-active', item.source === current.source && item.symbol === current.symbol);
      c.last.textContent = q.price === null ? '...' : formatPrice(q.price, precision);
      c.pct.textContent = formatPercent(change?.percent ?? null);
      c.pct.className = `wl-c-pct ${dir}`;
      c.abs.textContent = formatChange(change?.change ?? null, precision);
      c.abs.className = `wl-c-abs ${dir}`;
    }
  };

  const refresh = () => {
    root.hidden = !controller.open;
    root.classList.toggle('wl-cards-view', cardsView);
    if (controller.open && cardsView) renderCards();
    button.classList.toggle('active', controller.open);
    button.setAttribute('aria-pressed', String(controller.open));
    drawbarButton.classList.toggle('active', controller.open);
    if (layoutKey() !== listKey) renderList();
    renderQuotes();
    renderDetail();
  };

  /** The focused chart's symbol, large, under the list (like TradingView's symbol details). */
  const renderDetail = () => {
    const item = options.current();
    const q = controller.quote(item);
    const precision = options.precision(item);
    const change = q.price !== null && q.reference !== null ? computeChange(q.price, q.reference) : null;
    const dir = direction(change?.change ?? null);
    noteSection.show(item.source, item.symbol);
    const basis = q.basis === '24h' ? '24시간 대비' : q.basis === 'prev_close' ? '전일 종가 대비' : q.basis === 'prev_bar' ? '직전 봉 대비' : '';
    detail.replaceChildren(
      h('div', { class: 'wl-d-head' }, h('span', { class: 'wl-d-sym' }, options.label?.(item)?.name ?? item.symbol), h('span', { class: 'wl-d-src muted' }, options.label?.(item)?.sub ?? options.sourceName(item.source))),
      h('div', { class: 'wl-d-price' }, q.price === null ? '—' : formatPrice(q.price, precision)),
      h(
        'div',
        { class: `wl-d-chg ${dir}` },
        `${formatChange(change?.change ?? null, precision)}  ${formatPercent(change?.percent ?? null)}`,
        basis ? h('span', { class: 'wl-d-basis muted' }, ` ${basis}`) : null,
      ),
      ...(q.time ? [h('div', { class: 'wl-d-time muted' }, `업데이트 ${new Date(q.time).toLocaleString('ko-KR', { hour12: false })}`)] : []),
    );
  };

  // Showing, hiding and list changes paint at once; quote updates are batched.
  controller.onChange(() => {
    if (root.hidden === controller.open || layoutKey() !== listKey) refresh();
    else schedulePaint();
  });
  refresh();

  document.addEventListener('keydown', (e) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyW' && !topModal() && !isTypingTarget(e.target)) {
      e.preventDefault();
      controller.setOpen(!controller.open);
    }
  });

  return {
    root,
    button,
    drawbarButton,
    /** Repaint now, e.g. after the focused chart changed symbol. */
    refresh,
    /** Adds a symbol picked in symbol search. */
    addPicked(sourceId: string, meta: SymbolMeta) {
      if (controller.add({ source: sourceId, symbol: meta.symbol })) {
        options.toast(`${meta.symbol}을(를) 관심종목에 추가했습니다`);
        if (!controller.open) controller.setOpen(true);
      } else {
        options.toast(controller.items().length >= MAX_ITEMS ? `관심종목은 ${MAX_ITEMS}개까지 넣을 수 있습니다` : `${meta.symbol}은(는) 이미 관심종목에 있습니다`, 'error');
      }
    },
  };
}
