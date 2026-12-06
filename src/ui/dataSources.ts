import './dataSources.css';
import { h } from './dom';
import { createModal, type Modal } from './modal';
import { SOURCES, hasKey, sourceMarkets } from '../data/sources';
import { keyStore } from '../data/keys';
import { errorMessage } from '../data/http';
import type { DataSource, MarketType } from '../data/types';
import { CSV_SOURCE_ID, csvStore, datasetMeta } from '../data/csv';
import { getTimeframe } from '../data/timeframes';
import { csvBadge, openCsvImport, openImportedDataset } from './csvImport';

export const MARKET_LABELS: Record<MarketType, string> = {
  crypto: '코인',
  stock: '주식',
  etf: 'ETF',
  forex: '외환',
  index: '지수',
};

export function marketBadge(market: MarketType): HTMLElement {
  return h('span', { class: `mk-badge mk-${market}` }, MARKET_LABELS[market]);
}

const FRESHNESS_LABELS = { live: '실시간', delayed: '지연', 'end-of-day': '일봉 마감' } as const;

export const DATA_ICON =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/></svg>';

let modal: Modal | null = null;
let renderList: ((focus?: string) => void) | null = null;

/** Imported datasets: open, delete, or import another file. */
function csvCard(source: DataSource, rerender: () => void): HTMLElement {
  const datasets = csvStore().list();
  const day = (t: number) => new Date(t).toISOString().slice(0, 10);
  return h(
    'section',
    { class: 'ds-card', dataset: { source: source.id } },
    h(
      'div',
      { class: 'ds-head' },
      h('span', { class: 'ds-name' }, source.name),
      csvBadge(),
      h('span', { class: 'ds-fresh' }, '고정 데이터'),
      h('span', { class: 'spacer' }),
      h('span', { class: 'ds-keystate ok' }, '키 필요 없음'),
    ),
    h('p', { class: 'muted small ds-note' }, 'CSV 파일로 가져온 내 OHLCV 데이터입니다. 이 브라우저에만 저장되고 올라가지 않으며, 갱신되지 않아 알림이 울리지 않습니다.'),
    datasets.length
      ? h(
          'ul',
          { class: 'ds-datasets' },
          ...datasets.map((d) =>
            h(
              'li',
              { class: 'ds-dataset small' },
              h('span', { class: 'ds-name' }, d.name),
              h('span', { class: 'muted' }, `${getTimeframe(d.timeframe)!.label}, ${d.bars.toLocaleString('en-US')} bars, ${day(d.first)} to ${day(d.last)}`),
              h('span', { class: 'spacer' }),
              h('button', { class: 'btn small', type: 'button', onclick: () => (modal?.close(), openImportedDataset(datasetMeta(d))) }, '열기'),
              h(
                'button',
                {
                  class: 'btn small btn-ghost',
                  type: 'button',
                  'aria-label': `Delete ${d.name}`,
                  onclick: () => {
                    if (!window.confirm(`Delete the imported dataset ${d.name}? Its drawings stay saved but the data is removed from this browser.`)) return;
                    csvStore().remove(d.symbol);
                    rerender();
                  },
                },
                '지우기',
              ),
            ),
          ),
        )
      : null,
    h(
      'div',
      { class: 'ds-actions' },
      h('span', { class: 'spacer' }),
      h('button', { class: 'btn small btn-primary', type: 'button', onclick: () => (modal?.close(), openCsvImport()) }, 'CSV 가져오기'),
    ),
  );
}

function sourceCard(source: DataSource, rerender: () => void): HTMLElement {
  if (source.id === CSV_SOURCE_ID) return csvCard(source, rerender);
  const freshness = source.freshness ?? 'live';
  const head = h(
    'div',
    { class: 'ds-head' },
    h('span', { class: 'ds-name' }, source.name),
    ...sourceMarkets(source).map(marketBadge),
    h('span', { class: `ds-fresh ds-fresh-${freshness}` }, FRESHNESS_LABELS[freshness]),
    h('span', { class: 'spacer' }),
    source.auth
      ? h('span', { class: `ds-keystate${hasKey(source) ? ' ok' : ''}` }, hasKey(source) ? '저장됨' : '키 필요')
      : h('span', { class: 'ds-keystate ok' }, '키 필요 없음'),
  );
  const card = h('section', { class: 'ds-card', dataset: { source: source.id } }, head);
  const auth = source.auth;
  // Keyed sources describe their limits in the plan line instead.
  if (source.note && !auth) card.append(h('p', { class: 'muted small ds-note' }, source.note));
  if (!auth) return card;

  const saved = keyStore().get(source.id) ?? {};
  const inputs = auth.fields.map((f) => {
    const input = h('input', {
      class: 'text-input ds-input',
      type: f.secret ? 'password' : 'text',
      placeholder: f.placeholder ?? f.label,
      autocomplete: 'off',
      spellcheck: 'false',
      'aria-label': `${source.name} ${f.label}`,
      dataset: { field: f.id },
    }) as HTMLInputElement;
    input.value = saved[f.id] ?? '';
    return { field: f, input };
  });
  const status = h('p', { class: 'ds-status small', role: 'status' });
  const setStatus = (text: string, kind: 'ok' | 'error' | 'info') => {
    status.textContent = text;
    status.className = `ds-status small ds-${kind}`;
  };

  const save = (): boolean => {
    const values = Object.fromEntries(inputs.map(({ field, input }) => [field.id, input.value]));
    const missing = inputs.filter(({ input }) => !input.value.trim()).map(({ field }) => field.label);
    keyStore().set(source.id, values);
    if (missing.length) {
      setStatus(`비어 있음: ${missing.join(', ')}`, 'error');
      return false;
    }
    return true;
  };

  const testBtn = h('button', { class: 'btn small', type: 'button' }, '연결 확인') as HTMLButtonElement;
  testBtn.addEventListener('click', async () => {
    if (!save()) return;
    if (!source.testConnection) {
      setStatus('저장했습니다.', 'ok');
      return;
    }
    testBtn.disabled = true;
    setStatus('확인 중...', 'info');
    try {
      setStatus(await source.testConnection(), 'ok');
    } catch (error) {
      setStatus(errorMessage(error), 'error');
    } finally {
      testBtn.disabled = false;
    }
  });

  card.append(
    h('p', { class: 'muted small ds-plan' }, auth.plan),
    h(
      'div',
      { class: 'ds-fields' },
      ...inputs.map(({ field, input }) => h('label', { class: 'ds-field' }, h('span', { class: 'small muted' }, field.label), input)),
    ),
    h(
      'div',
      { class: 'ds-actions' },
      h('a', { class: 'ds-link small', href: auth.signupUrl, target: '_blank', rel: 'noopener noreferrer' }, `${source.name} 키 발급`),
      h('span', { class: 'spacer' }),
      h(
        'button',
        {
          class: 'btn small btn-ghost',
          type: 'button',
          onclick: () => {
            keyStore().clear(source.id);
            for (const { input } of inputs) input.value = '';
            rerender();
          },
        },
        '키 삭제',
      ),
      h(
        'button',
        {
          class: 'btn small',
          type: 'button',
          onclick: () => {
            if (save()) {
              const badge = head.querySelector('.ds-keystate');
              if (badge) {
                badge.textContent = '저장됨';
                badge.classList.add('ok');
              }
              setStatus('저장했습니다. 이 브라우저에만 보관됩니다.', 'ok');
            }
          },
        },
        '저장',
      ),
      testBtn,
    ),
    status,
  );
  for (const { input } of inputs) {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        testBtn.click();
      }
    });
  }
  return card;
}

function ensureModal(): Modal {
  if (modal) return modal;
  const m = createModal('데이터 소스', { className: 'modal-data' });
  const list = h('div', { class: 'ds-list' });
  m.body.append(
    h(
      'p',
      { class: 'ds-privacy small' },
      h('strong', {}, '키는 이 브라우저에만 남습니다. '),
      '각 키는 이 브라우저 저장소에 보관되고 해당 제공처에만 전송됩니다(한투 키는 Vercel 환경 변수에만 있습니다). 시세 데이터는 개인 열람용이며 각 제공처 약관을 따릅니다.',
    ),
    list,
  );
  renderList = (focus) => {
    const rerender = () => renderList?.();
    list.replaceChildren(...SOURCES.map((s) => sourceCard(s, rerender)));
    if (focus) {
      const card = list.querySelector<HTMLElement>(`[data-source="${focus}"]`);
      card?.classList.add('ds-focus');
      requestAnimationFrame(() => {
        card?.scrollIntoView({ block: 'nearest' });
        card?.querySelector<HTMLInputElement>('input')?.focus();
      });
    }
  };
  modal = m;
  return m;
}

/** Opens the Data sources dialog, optionally scrolled to one source's key form. */
export function openDataSources(sourceId?: string): void {
  const m = ensureModal();
  renderList?.(sourceId);
  m.open();
}

/** Top bar button that opens the dialog. */
export function createDataSourcesButton(): HTMLButtonElement {
  return h(
    'button',
    { class: 'tb-btn', title: '데이터 소스와 API 키', onclick: () => openDataSources() },
    h('span', { html: DATA_ICON }),
    h('span', { class: 'tb-label' }, '데이터'),
  ) as HTMLButtonElement;
}
