/**
 * The Compare button and its dialog: the compared symbols with their color and change since
 * the left edge of the chart, a remove button for each, and Add symbol, which opens symbol search.
 * With nothing compared yet the button goes straight to symbol search.
 */
import { getSource } from '../data/sources';
import { h } from '../ui/dom';
import { createModal } from '../ui/modal';
import type { CompareReport } from './controller';
import { MAX_COMPARE, type CompareSymbol } from './series';
import './compare.css';

export const COMPARE_ICON =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 18l5-6 4 3 4-6 5 4"/><path d="M3 12l5-3 4 2 4-5 5 1" stroke-dasharray="2 2.5"/></svg>';

export interface ComparePanelDeps {
  report(): CompareReport[];
  remove(item: CompareSymbol): void;
  /** Opens symbol search; a pick calls the app's add. */
  search(): void;
}

export interface ComparePanel {
  button: HTMLButtonElement;
  /** Opens the dialog, or symbol search when nothing is compared yet. */
  open(): void;
  close(): void;
  /** Redraws the dialog and the button state after the list changed. */
  refresh(): void;
}

const pct = (v: number | null) => (v === null ? '' : `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`);

export function createComparePanel(deps: ComparePanelDeps): ComparePanel {
  const modal = createModal('종목 비교', {
    className: 'modal-small modal-compare',
    help: '지금 차트 위에 다른 종목을 함께 그려 움직임을 비교합니다. 가격 단위가 달라도 비교할 수 있게 가격 축이 퍼센트(시작점 대비 변동률)로 바뀝니다. 예: 비트코인 차트에 이더리움을 겹쳐 누가 더 올랐는지 보기.',
  });
  const list = h('div', { class: 'cmp-list' });
  // Close first: the search dialog was created earlier, so it would open underneath this one.
  const addBtn = h('button', { class: 'btn btn-primary', type: 'button', onclick: () => (modal.close(), deps.search()) }, '종목 추가');
  const note = h('p', { class: 'cmp-note muted' });
  modal.body.append(list, h('div', { class: 'cmp-actions' }, addBtn), note);

  const button = h(
    'button',
    { class: 'tb-btn', title: '이 차트에 다른 종목 겹쳐 비교', onclick: () => panel.open() },
    h('span', { class: 'tb-icon', html: COMPARE_ICON }),
    h('span', { class: 'tb-label' }, '비교'),
  );

  const render = () => {
    const rows = deps.report();
    button.classList.toggle('active', rows.length > 0);
    list.replaceChildren(
      ...rows.map((r) =>
        h(
          'div',
          { class: 'cmp-row' },
          h('span', { class: 'cmp-swatch', style: `background:${r.color}` }),
          h('span', { class: 'cmp-name' }, h('span', { class: 'cmp-symbol' }, r.symbol), h('span', { class: 'muted' }, getSource(r.source).name)),
          h(
            'span',
            { class: `cmp-change ${r.error ? 'muted' : (r.changePercent ?? 0) >= 0 ? 'up' : 'down'}`, title: '차트 왼쪽 끝 대비 변동' },
            r.error ? 'could not load' : r.loading ? 'loading' : pct(r.changePercent),
          ),
          h('button', {
            class: 'icon-btn cmp-remove',
            type: 'button',
            title: `Remove ${r.symbol}`,
            'aria-label': `Remove ${r.symbol}`,
            html: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
            onclick: () => {
              deps.remove({ source: r.source, symbol: r.symbol });
              render();
            },
          }),
        ),
      ),
    );
    const full = rows.length >= MAX_COMPARE;
    addBtn.disabled = full;
    note.textContent = full
      ? `You can compare up to ${MAX_COMPARE} symbols. Remove one to add another.`
      : '각 선은 차트 왼쪽 끝에서 이 차트 가격과 같은 곳에서 시작합니다. 퍼센트 축에서는 각 선이 거기서부터의 변동률을 보여 줍니다.';
  };

  const panel: ComparePanel = {
    button,
    open() {
      if (deps.report().length === 0) {
        deps.search();
        return;
      }
      render();
      modal.open();
    },
    close: () => modal.close(),
    refresh() {
      if (modal.isOpen()) render();
      else button.classList.toggle('active', deps.report().length > 0);
    },
  };
  return panel;
}
