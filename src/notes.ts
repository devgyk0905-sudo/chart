/**
 * Per-symbol memo and notes. The memo is one short line (a full name for a ticker such as
 * "CL1! = WTI 원유") shown when the pointer rests on the symbol in the watchlist; notes are longer
 * dated entries, like TradingView's symbol notes. Kept in local storage, so cloud sync carries them.
 */
import { h } from './ui/dom';
import { createModal } from './ui/modal';

const KEY = 'scandle.notes.v1';

export interface SymbolNote {
  id: string;
  text: string;
  /** Last edit, ms. */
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

export function symbolMemo(source: string, symbol: string): string {
  return readAll()[keyOf(source, symbol)]?.memo ?? '';
}

export function symbolNotes(source: string, symbol: string): SymbolNote[] {
  return [...(readAll()[keyOf(source, symbol)]?.notes ?? [])].sort((a, b) => b.t - a.t);
}

export function hasNotes(source: string, symbol: string): boolean {
  const e = readAll()[keyOf(source, symbol)];
  return !!(e?.memo || e?.notes?.length);
}

function update(source: string, symbol: string, change: (e: Entry) => void): void {
  const all = readAll();
  const e = (all[keyOf(source, symbol)] ??= {});
  change(e);
  writeAll(all);
}

const fmtTime = (t: number) => new Date(t).toLocaleString('ko-KR', { year: '2-digit', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Memo and notes of one symbol. `label` is what the user sees for it (Korean stock name, ticker). */
export function openNotes(source: string, symbol: string, label = symbol): void {
  const modal = createModal(`${label} 메모·노트`, { className: 'notes-modal', onClose: () => modal.root.remove() });
  const memo = h('input', {
    class: 'text-input',
    type: 'text',
    maxlength: '120',
    placeholder: '예: 브렌트유 선물 (관심종목에 마우스를 올리면 보입니다)',
  }) as HTMLInputElement;
  memo.value = symbolMemo(source, symbol);
  memo.addEventListener('change', () => update(source, symbol, (e) => (e.memo = memo.value.trim() || undefined)));

  const list = h('div', { class: 'notes-list' });
  const draft = h('textarea', { class: 'text-input notes-draft', rows: '4', placeholder: '새 노트' }) as HTMLTextAreaElement;
  const paint = () => {
    const notes = symbolNotes(source, symbol);
    list.replaceChildren(
      ...(notes.length === 0
        ? [h('p', { class: 'muted small' }, '노트가 없습니다.')]
        : notes.map((n) => {
            const body = h('textarea', { class: 'text-input notes-text', rows: String(Math.min(10, Math.max(2, n.text.split('\n').length))) }) as HTMLTextAreaElement;
            body.value = n.text;
            body.addEventListener('change', () => {
              update(source, symbol, (e) => {
                const it = e.notes?.find((x) => x.id === n.id);
                if (it) {
                  it.text = body.value;
                  it.t = Date.now();
                }
              });
              paint();
            });
            return h(
              'div',
              { class: 'notes-item' },
              h(
                'div',
                { class: 'notes-meta muted small' },
                h('span', {}, fmtTime(n.t)),
                h('button', {
                  class: 'btn btn-ghost btn-tiny',
                  onclick: () => {
                    if (!window.confirm('이 노트를 지울까요?')) return;
                    update(source, symbol, (e) => (e.notes = (e.notes ?? []).filter((x) => x.id !== n.id)));
                    paint();
                  },
                }, '삭제'),
              ),
              body,
            );
          })),
    );
  };
  paint();
  const add = () => {
    const text = draft.value.trim();
    if (!text) return;
    update(source, symbol, (e) => (e.notes = [...(e.notes ?? []), { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text, t: Date.now() }]));
    draft.value = '';
    paint();
  };
  draft.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      add();
    }
  });
  modal.body.append(
    h('label', { class: 'se-label' }, '메모 (한 줄 · 정식 명칭 등)'),
    memo,
    h('label', { class: 'se-label', style: 'margin-top:12px;display:block' }, '노트'),
    draft,
    h('div', { class: 'modal-actions' }, h('button', { class: 'btn btn-primary', onclick: add }, '노트 추가 (Ctrl+Enter)')),
    list,
  );
  modal.open();
  memo.focus();
}

/** Small hover tip for watchlist rows: shows the memo while the pointer is on the row. */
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
