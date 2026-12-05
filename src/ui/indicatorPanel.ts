import { h, ICONS } from './dom';
import { createModal } from './modal';
import { INDICATORS, getIndicatorDef, paramLabel } from '../chart/indicators';
import type { PaneKind } from '../store/layout';
import { favorites, starButton } from './indicatorFavs';

export interface ActiveIndicator {
  id: string;
  name: string;
  pane: PaneKind;
  params: number[];
}

export interface IndicatorPanelOptions {
  list: () => ActiveIndicator[];
  add: (name: string) => void;
  remove: (id: string) => void;
  update: (id: string, params: number[]) => void;
  /** Extra rows for the "On chart" list (scripts). Gets a callback that re-renders the list. */
  extraActive?: (rerender: () => void) => Node[];
  /** Extra catalog groups (my scripts, script examples), filtered by the search text. */
  extraCatalog?: (query: string, rerender: () => void) => Node[];
  /** Catalog groups shown after the built-in indicators (script examples). */
  extraCatalogEnd?: (query: string, rerender: () => void) => Node[];
  /** Starred scripts for the 즐겨찾기 group (keys `m:` my scripts, `e:` examples). */
  favoriteScripts?: (keys: string[], query: string, rerender: () => void) => Node[];
  /** "+ 새 스크립트 만들기". */
  newScript?: () => void;
}

export function createIndicatorPanel(options: IndicatorPanelOptions) {
  const modal = createModal('지표', { className: 'modal-indicators' });
  const filter = h('input', {
    class: 'search-input',
    type: 'text',
    placeholder: '지표 검색',
    autocomplete: 'off',
    spellcheck: 'false',
    'aria-label': '지표 검색',
  }) as HTMLInputElement;
  const catalog = h('div', { class: 'catalog' });
  const activeList = h('div', { class: 'active-list' });

  modal.body.append(
    h(
      'div',
      { class: 'ind-grid' },
      h(
        'section',
        { class: 'ind-col' },
        h('div', { class: 'search-row' }, h('span', { class: 'search-icon', html: ICONS.search }), filter),
        ...(options.newScript
          ? [h('button', { class: 'btn btn-ghost ind-new-script', title: '스크립트(Pine v5 문법)로 지표를 직접 작성합니다', onclick: () => { modal.close(); options.newScript!(); } }, '+ 새 스크립트 만들기')]
          : []),
        catalog,
      ),
      h('section', { class: 'ind-col' }, h('h3', { class: 'col-title' }, '차트에 있는 지표'), activeList),
    ),
  );

  const renderCatalog = () => {
    const q = filter.value.trim().toLowerCase();
    const defs = INDICATORS.filter((d) => !q || d.name.toLowerCase().includes(q) || d.label.toLowerCase().includes(q));
    const item = (d: (typeof INDICATORS)[number]) => {
      const run = () => {
        options.add(d.name);
        renderActive();
      };
      return h(
        'div',
        {
          class: 'catalog-item',
          role: 'button',
          tabindex: '0',
          title: `${d.label} 추가`,
          onclick: run,
          onkeydown: (e: KeyboardEvent) => {
            if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
            e.preventDefault();
            run();
          },
        },
        h('span', { class: 'catalog-name' }, d.name),
        h('span', { class: 'catalog-label muted' }, d.label),
        starButton(`b:${d.name}`, renderAll),
        h('span', { class: 'catalog-add' }, '+'),
      );
    };
    const group = (pane: PaneKind, title: string) => {
      const items = defs.filter((d) => d.pane === pane);
      if (items.length === 0) return null;
      return h('div', { class: 'catalog-group' }, h('div', { class: 'catalog-title muted' }, title), ...items.map(item));
    };
    const favKeys = favorites();
    const favBuiltIn = favKeys.flatMap((k) => (k.startsWith('b:') ? defs.filter((d) => d.name === k.slice(2)) : []));
    const favScripts = options.favoriteScripts?.(favKeys, q, renderAll) ?? [];
    const favGroup = favBuiltIn.length || favScripts.length
      ? h('div', { class: 'catalog-group catalog-favs' }, h('div', { class: 'catalog-title muted' }, '★ 즐겨찾기'), ...favBuiltIn.map(item), ...favScripts)
      : null;
    catalog.replaceChildren(
      ...(favGroup ? [favGroup] : []),
      ...(options.extraCatalog?.(q, renderAll) ?? []),
      ...[group('main', '가격 위 지표'), group('sub', '보조 지표·거래량')].filter((x): x is HTMLDivElement => !!x),
      ...(options.extraCatalogEnd?.(q, renderAll) ?? []),
    );
  };

  const renderActive = () => {
    const items = options.list();
    const extra = options.extraActive?.(() => renderActive()) ?? [];
    if (items.length === 0 && extra.length === 0) {
      activeList.replaceChildren(h('p', { class: 'muted empty' }, 'No indicators yet. Pick one from the list.'));
      return;
    }
    activeList.replaceChildren(
      ...items.map((ind) => {
        const def = getIndicatorDef(ind.name);
        let params = [...ind.params];
        const fields = h('div', { class: 'param-fields' });
        const commit = () => options.update(ind.id, params);
        const renderFields = () => {
          const nodes: Node[] = params.map((value, i) => {
              const input = h('input', {
                type: 'number',
                class: 'param-input',
                step: 'any',
                value: String(value),
                'aria-label': `${ind.name} ${paramLabel(def, i)}`,
              }) as HTMLInputElement;
              input.addEventListener('change', () => {
                const v = Number(input.value);
                if (!Number.isFinite(v) || v <= 0) {
                  input.value = String(params[i]);
                  return;
                }
                params[i] = v;
                commit();
              });
              const removeBtn =
                def?.variadic && params.length > 1
                  ? h('button', {
                      class: 'icon-btn tiny',
                      title: 'Remove line',
                      'aria-label': 'Remove line',
                      html: ICONS.close,
                      onclick: () => {
                        params = params.filter((_, j) => j !== i);
                        commit();
                        renderFields();
                      },
                    })
                  : null;
              return h('label', { class: 'param' }, h('span', { class: 'param-label muted' }, paramLabel(def, i)), h('span', { class: 'param-row' }, input, removeBtn));
            });
          if (def?.variadic) {
            nodes.push(
              h(
                  'button',
                  {
                    class: 'btn btn-ghost small',
                    onclick: () => {
                      const last = params[params.length - 1] ?? 10;
                      params = [...params, Math.round(last * 2)];
                      commit();
                      renderFields();
                    },
                  },
                  '+ Line',
                ),
            );
          }
          fields.replaceChildren(...nodes);
        };
        renderFields();
        return h(
          'div',
          { class: 'active-item' },
          h(
            'div',
            { class: 'active-head' },
            h('span', { class: 'catalog-name' }, ind.name),
            h('span', { class: 'muted' }, def?.label ?? ''),
            h('span', { class: 'pill' }, ind.pane === 'main' ? 'price' : 'pane'),
            h('button', {
              class: 'icon-btn',
              title: `Remove ${ind.name}`,
              'aria-label': `Remove ${ind.name}`,
              html: ICONS.trash,
              onclick: () => {
                options.remove(ind.id);
                renderActive();
              },
            }),
          ),
          params.length > 0 || def?.variadic ? fields : h('p', { class: 'muted small' }, 'No parameters'),
        );
      }),
      ...extra,
    );
  };

  filter.addEventListener('input', renderCatalog);
  function renderAll(): void {
    renderCatalog();
    renderActive();
  }
  filter.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const first = catalog.querySelector<HTMLButtonElement>('.catalog-item');
      first?.click();
    }
  });

  return {
    open() {
      filter.value = '';
      renderCatalog();
      renderActive();
      modal.open();
      requestAnimationFrame(() => filter.focus());
    },
    refresh() {
      if (modal.isOpen()) renderActive();
    },
    isOpen: () => modal.isOpen(),
    close: () => modal.close(),
  };
}
