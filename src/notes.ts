/**
 * Per-symbol 간단메모 and notes.
 *
 * - 간단메모: one line (a full name for a ticker, say), edited from the button left of the chart
 *   legend and shown when the pointer rests on the symbol in the watchlist.
 * - 노트: longer dated entries with pictures, like TradingView's symbol notes, kept under the
 *   watchlist's symbol details.
 *
 * All of it lives in local storage, so cloud sync carries it. Pictures are shrunk and stored one
 * per key, so a single note never makes one huge item.
 */
import { h } from './ui/dom';

const KEY = 'scandle.notes.v1';
const IMG_KEY = (id: string) => `scandle.noteimg.${id}`;
const MAX_IMG_SIDE = 1280;

export interface SymbolNote {
  id: string;
  text: string;
  /** Ids of pictures (see noteImage). */
  images?: string[];
  /** Written, ms. */
  t: number;
}

interface Entry {
  memo?: string;
  notes?: SymbolNote[];
}

const listeners = new Set<() => void>();
export const onNotesChange = (fn: () => void): (() => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

function readAll(): Record<string, Entry> {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? '{}') as unknown;
    return raw && typeof raw === 'object' ? (raw as Record<string, Entry>) : {};
  } catch {
    return {};
  }
}

function writeAll(all: Record<string, Entry>): void {
  for (const k of Object.keys(all)) {
    const e = all[k];
    if (!e.memo && !(e.notes && e.notes.length)) delete all[k];
  }
  try {
    window.localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage full */
  }
  for (const fn of listeners) fn();
}

const keyOf = (source: string, symbol: string) => `${source}:${symbol}`;
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function update(source: string, symbol: string, change: (e: Entry) => void): void {
  const all = readAll();
  const e = (all[keyOf(source, symbol)] ??= {});
  change(e);
  writeAll(all);
}

export function symbolMemo(source: string, symbol: string): string {
  return readAll()[keyOf(source, symbol)]?.memo ?? '';
}

export function setMemo(source: string, symbol: string, memo: string): void {
  update(source, symbol, (e) => (e.memo = memo.trim() || undefined));
}

export function symbolNotes(source: string, symbol: string): SymbolNote[] {
  return [...(readAll()[keyOf(source, symbol)]?.notes ?? [])].sort((a, b) => b.t - a.t);
}

/** Every symbol's notes, newest first, with the symbol they belong to. */
export function allNotes(): Array<{ source: string; symbol: string; note: SymbolNote }> {
  const out: Array<{ source: string; symbol: string; note: SymbolNote }> = [];
  for (const [key, e] of Object.entries(readAll())) {
    const cut = key.indexOf(':');
    const source = key.slice(0, cut);
    const symbol = key.slice(cut + 1);
    for (const note of e.notes ?? []) out.push({ source, symbol, note });
  }
  return out.sort((a, b) => b.note.t - a.note.t);
}

export function hasNotes(source: string, symbol: string): boolean {
  const e = readAll()[keyOf(source, symbol)];
  return !!(e?.memo || e?.notes?.length);
}

export function noteImage(id: string): string | null {
  return window.localStorage.getItem(IMG_KEY(id));
}

function storeImages(dataUrls: string[]): string[] {
  const ids: string[] = [];
  for (const url of dataUrls) {
    const id = newId();
    try {
      window.localStorage.setItem(IMG_KEY(id), url);
      ids.push(id);
    } catch {
      /* storage full: the picture is left out */
    }
  }
  return ids;
}

function dropImages(ids: string[] | undefined): void {
  for (const id of ids ?? []) window.localStorage.removeItem(IMG_KEY(id));
}

export function addNote(source: string, symbol: string, text: string, images: string[]): void {
  const ids = storeImages(images);
  update(source, symbol, (e) => (e.notes = [...(e.notes ?? []), { id: newId(), text, images: ids.length ? ids : undefined, t: Date.now() }]));
}

export function editNote(source: string, symbol: string, id: string, text: string, keep: string[], added: string[]): void {
  update(source, symbol, (e) => {
    const n = e.notes?.find((x) => x.id === id);
    if (!n) return;
    dropImages((n.images ?? []).filter((x) => !keep.includes(x)));
    const ids = [...keep, ...storeImages(added)];
    n.text = text;
    n.images = ids.length ? ids : undefined;
  });
}

export function deleteNote(source: string, symbol: string, id: string): void {
  update(source, symbol, (e) => {
    const n = e.notes?.find((x) => x.id === id);
    dropImages(n?.images);
    e.notes = (e.notes ?? []).filter((x) => x.id !== id);
  });
}

/** The app hands in how to picture the chart on screen (with drawings and indicators). */
let chartSnapshot: (() => Promise<string | null> | string | null) | null = null;
export function setChartSnapshot(fn: () => Promise<string | null> | string | null): void {
  chartSnapshot = fn;
}

/** Shrinks a data URL picture the same way as an attached one. */
async function shrinkDataUrl(url: string): Promise<string> {
  const blob = await (await fetch(url)).blob();
  return shrinkImage(blob);
}

/** Shrinks a picture to at most MAX_IMG_SIDE and returns it as a JPEG data URL. */
export function shrinkImage(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, MAX_IMG_SIDE / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#131722';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('image'));
    };
    img.src = url;
  });
}

/** 간단메모: a one-line box under the chart's memo button. */
export function openMemo(source: string, symbol: string, anchor: HTMLElement): void {
  document.querySelector('.memo-pop')?.remove();
  const input = h('input', { class: 'text-input memo-input', type: 'text', maxlength: '120', 'aria-label': '간단메모' }) as HTMLInputElement;
  input.value = symbolMemo(source, symbol);
  const pop = h('div', { class: 'memo-pop' }, h('span', { class: 'memo-label' }, '간단메모 :'), input);
  const r = anchor.getBoundingClientRect();
  pop.style.left = `${r.left}px`;
  pop.style.top = `${r.bottom + 6}px`;
  document.body.append(pop);
  input.focus();
  input.select();
  const close = (save: boolean) => {
    if (save) setMemo(source, symbol, input.value);
    pop.remove();
    document.removeEventListener('pointerdown', outside, true);
  };
  const outside = (e: Event) => {
    if (!pop.contains(e.target as Node)) close(true);
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') close(true);
    else if (e.key === 'Escape') close(false);
    e.stopPropagation();
  });
  setTimeout(() => document.addEventListener('pointerdown', outside, true));
}

/** Full-size picture over the page; a click closes it. */
export function showImage(url: string): void {
  const over = h('div', { class: 'note-img-view', onclick: () => over.remove() }, h('img', { src: url, alt: '' }));
  document.body.append(over);
}

const fmtTime = (t: number) => new Date(t).toLocaleString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

/**
 * The 노트 section under the watchlist's symbol details: the symbol's notes, newest first, and a
 * box to write one with pictures (attach, or paste into the box).
 */
export function createNotesSection(): { el: HTMLElement; show(source: string, symbol: string): void } {
  const el = h('div', { class: 'wl-notes' });
  let source = '';
  let symbol = '';
  /** The note being edited, or 'new' while writing one; null shows the list. */
  let editing: string | null = null;

  const composer = (note: SymbolNote | null) => {
    const text = h('textarea', { class: 'text-input note-text', rows: '4', 'aria-label': '노트' }) as HTMLTextAreaElement;
    text.value = note?.text ?? '';
    const keep = [...(note?.images ?? [])];
    const added: string[] = [];
    const thumbs = h('div', { class: 'note-thumbs' });
    const paintThumbs = () => {
      thumbs.replaceChildren(
        ...keep.map((id, i) => thumb(noteImage(id) ?? '', () => { keep.splice(i, 1); paintThumbs(); })),
        ...added.map((url, i) => thumb(url, () => { added.splice(i, 1); paintThumbs(); })),
      );
    };
    const thumb = (url: string, remove: () => void) =>
      h('div', { class: 'note-thumb' }, h('img', { src: url, alt: '' }), h('button', { class: 'note-thumb-x', title: '사진 빼기', 'aria-label': '사진 빼기', onclick: remove }, '×'));
    const addFiles = async (files: Iterable<Blob>) => {
      for (const f of files) {
        if (!f.type.startsWith('image/')) continue;
        try {
          added.push(await shrinkImage(f));
        } catch {
          /* not a picture the browser can read */
        }
      }
      paintThumbs();
    };
    text.addEventListener('paste', (e) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length) {
        e.preventDefault();
        void addFiles(files);
      }
    });
    text.addEventListener('keydown', (e) => e.stopPropagation());
    // Pictures dragged in from the computer: the box lights up while they are over it.
    const isFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
    const boxEvents = (box: HTMLElement) => {
      box.addEventListener('dragover', (e) => {
        if (!isFiles(e)) return;
        e.preventDefault();
        e.stopPropagation();
        box.classList.add('drop');
      });
      box.addEventListener('dragleave', (e) => {
        if (!box.contains(e.relatedTarget as Node)) box.classList.remove('drop');
      });
      box.addEventListener('drop', (e) => {
        if (!isFiles(e)) return;
        e.preventDefault();
        e.stopPropagation();
        box.classList.remove('drop');
        void addFiles(Array.from(e.dataTransfer?.files ?? []));
      });
    };
    const file = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true }) as HTMLInputElement;
    file.addEventListener('change', () => void addFiles(file.files ?? []));
    const camera = h('button', {
      class: 'note-camera',
      type: 'button',
      title: '사진 넣기 (붙여넣기도 됩니다)',
      'aria-label': '사진 넣기',
      html: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
      onclick: () => file.click(),
    });
    const snap = h('button', {
      class: 'note-camera note-snap',
      type: 'button',
      title: '지금 차트 화면 캡처해서 넣기',
      'aria-label': '차트 캡처 넣기',
      html: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M3 8V4h4M17 4h4v4M21 16v4h-4M7 20H3v-4"/><path d="M7 15l3-4 3 3 4-5"/></svg>',
      onclick: async () => {
        const url = await chartSnapshot?.();
        if (!url) return;
        try {
          added.push(await shrinkDataUrl(url));
          paintThumbs();
        } catch {
          /* could not read the picture */
        }
      },
    });
    paintThumbs();
    const save = () => {
      const body = text.value.trim();
      if (!body && keep.length + added.length === 0) return;
      if (note) editNote(source, symbol, note.id, body, keep, added);
      else addNote(source, symbol, body, added);
      editing = null;
      paint();
    };
    setTimeout(() => text.focus());
    const noteBox = h('div', { class: 'note-box' }, text, thumbs, h('div', { class: 'note-box-tools' }, snap, camera), file);
    boxEvents(noteBox);
    return h(
      'div',
      { class: 'note-composer' },
      noteBox,
      h(
        'div',
        { class: 'note-actions' },
        h('button', { class: 'btn btn-ghost', onclick: () => { editing = null; paint(); } }, '취소'),
        h('button', { class: 'btn btn-primary', onclick: save }, note ? '저장' : '넣기'),
      ),
    );
  };

  const noteView = (n: SymbolNote) =>
    h(
      'div',
      { class: 'note-item' },
      ...(n.images?.length
        ? [h('div', { class: 'note-imgs' }, ...n.images.map((id) => noteImage(id)).filter((u): u is string => !!u).map((u) => h('img', { src: u, alt: '', onclick: () => showImage(u) })))]
        : []),
      ...(n.text ? [h('div', { class: 'note-body' }, n.text)] : []),
      h(
        'div',
        { class: 'note-foot' },
        h('span', { class: 'muted' }, fmtTime(n.t)),
        h('span', { class: 'note-tools' },
          h('button', { class: 'note-tool', onclick: () => { editing = n.id; paint(); } }, '편집'),
          h('button', {
            class: 'note-tool',
            onclick: () => {
              if (!window.confirm('이 노트를 지울까요?')) return;
              deleteNote(source, symbol, n.id);
              paint();
            },
          }, '삭제'),
        ),
      ),
    );

  const paint = () => {
    const notes = symbolNotes(source, symbol);
    const head = h(
      'div',
      { class: 'wl-notes-head' },
      h('span', { class: 'wl-notes-title' }, `노트${notes.length ? ` ${notes.length}` : ''}`),
      h('button', {
        class: 'icon-btn tiny',
        title: '노트 넣기',
        'aria-label': '노트 넣기',
        html: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/></svg>',
        onclick: () => { editing = 'new'; paint(); },
      }),
    );
    const body: HTMLElement[] = [];
    if (editing === 'new') body.push(composer(null));
    for (const n of notes) body.push(editing === n.id ? composer(n) : noteView(n));
    el.replaceChildren(head, h('div', { class: 'wl-notes-list' }, ...body));
  };

  // Notes written elsewhere (another chart, a sync) show here too, unless one is being written.
  onNotesChange(() => {
    if (source && !editing) paint();
  });

  return {
    el,
    show(src: string, sym: string) {
      if (src === source && sym === symbol) return;
      editing = null;
      source = src;
      symbol = sym;
      paint();
    },
  };
}

/** Small hover tip for watchlist rows: shows the 간단메모 while the pointer is on the row. */
let tip: HTMLElement | null = null;
export function attachMemoTip(el: HTMLElement, source: string, symbol: string): void {
  el.addEventListener('mouseenter', () => {
    const text = symbolMemo(source, symbol);
    if (!text) return;
    tip ??= document.body.appendChild(h('div', { class: 'memo-tip' }));
    tip.textContent = text;
    tip.hidden = false;
    const box = el.getBoundingClientRect();
    const w = tip.offsetWidth;
    tip.style.top = `${box.top + box.height / 2 - tip.offsetHeight / 2}px`;
    tip.style.left = `${Math.max(4, box.left - w - 8)}px`;
  });
  el.addEventListener('mouseleave', () => {
    if (tip) tip.hidden = true;
  });
}
