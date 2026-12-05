/**
 * 노트 모아보기: every symbol's notes in one place, by day, newest first, with a search box —
 * a trading journal. A note's symbol opens that chart.
 */
import { h, ICONS } from './dom';
import { allNotes, noteImage, onNotesChange, showImage } from '../notes';
import { kisName } from '../data/kis';

export const NOTES_ICON =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7M9 16h5"/></svg>';

const dayOf = (t: number) => new Date(t).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' });
const timeOf = (t: number) => new Date(t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });

export class NotesPanel {
  readonly el: HTMLElement;
  open = false;
  onToggle?: (open: boolean) => void;
  private readonly list: HTMLElement;
  private readonly search: HTMLInputElement;
  private onlyCurrent = false;

  constructor(
    private readonly current: () => { source: string; symbol: string },
    private readonly openSymbol: (source: string, symbol: string) => void,
  ) {
    this.list = h('div', { class: 'np-list' });
    this.search = h('input', { class: 'text-input np-search', type: 'search', 'aria-label': '노트 검색' }) as HTMLInputElement;
    this.search.addEventListener('input', () => this.refresh());
    this.search.addEventListener('keydown', (e) => e.stopPropagation());
    const scope = (label: string, only: boolean) =>
      h('button', {
        class: `np-scope${this.onlyCurrent === only ? ' active' : ''}`,
        dataset: { only: only ? '1' : '0' },
        onclick: () => {
          this.onlyCurrent = only;
          this.el.querySelectorAll('.np-scope').forEach((b) => b.classList.toggle('active', (b as HTMLElement).dataset.only === (only ? '1' : '0')));
          this.refresh();
        },
      }, label);
    this.el = h(
      'section',
      { class: 'ot-panel np-panel', 'aria-label': '노트 모아보기', hidden: true },
      h(
        'header',
        { class: 'ot-head np-head' },
        h('span', { class: 'ot-title' }, '노트 모아보기'),
        h('button', { class: 'ot-btn', title: '닫기', 'aria-label': '닫기', html: ICONS.close, onclick: () => this.setOpen(false) }),
      ),
      h('div', { class: 'np-tools' }, this.search, h('div', { class: 'np-scopes' }, scope('전체', false), scope('이 종목', true))),
      this.list,
    );
    onNotesChange(() => {
      if (this.open) this.refresh();
    });
  }

  setOpen(open: boolean): void {
    this.open = open;
    this.el.hidden = !open;
    if (open) this.refresh();
    this.onToggle?.(open);
  }

  refresh(): void {
    const q = this.search.value.trim().toLowerCase();
    const cur = this.current();
    const label = (source: string, symbol: string) => (source === 'kis' ? kisName(symbol) ?? symbol : symbol);
    const notes = allNotes().filter(({ source, symbol, note }) => {
      if (this.onlyCurrent && (source !== cur.source || symbol !== cur.symbol)) return false;
      if (!q) return true;
      return note.text.toLowerCase().includes(q) || symbol.toLowerCase().includes(q) || label(source, symbol).toLowerCase().includes(q);
    });
    if (notes.length === 0) {
      this.list.replaceChildren(h('p', { class: 'ot-empty' }, q ? '찾는 노트가 없습니다.' : '아직 노트가 없습니다. 관심종목 아래 노트 칸에서 쓸 수 있습니다.'));
      return;
    }
    const rows: HTMLElement[] = [];
    let day = '';
    for (const { source, symbol, note } of notes) {
      const d = dayOf(note.t);
      if (d !== day) {
        day = d;
        rows.push(h('div', { class: 'np-day' }, d));
      }
      const imgs = (note.images ?? []).map((id) => noteImage(id)).filter((u): u is string => !!u);
      rows.push(
        h(
          'article',
          { class: 'np-item' },
          h(
            'div',
            { class: 'np-meta' },
            h('button', { class: 'np-symbol', title: `${symbol} 차트 열기`, onclick: () => this.openSymbol(source, symbol) }, label(source, symbol)),
            h('span', { class: 'muted' }, timeOf(note.t)),
          ),
          ...(imgs.length ? [h('div', { class: 'np-imgs' }, ...imgs.map((u) => h('img', { src: u, alt: '', onclick: () => showImage(u) })))] : []),
          ...(note.text ? [h('div', { class: 'np-text' }, note.text)] : []),
        ),
      );
    }
    this.list.replaceChildren(...rows);
  }
}
