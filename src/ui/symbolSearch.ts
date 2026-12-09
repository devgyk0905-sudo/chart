import { h, ICONS } from './dom';
import { createModal } from './modal';
import { displayName, matchesAllWords, queryWords, searchSymbols } from '../data/search';
import { SOURCES, getSource, hasKey, loadSymbols, sourceMarkets } from '../data/sources';
import { errorMessage } from '../data/http';
import { keyStore } from '../data/keys';
import type { DataSource, SymbolMeta } from '../data/types';
import type { KeyValueStorage } from '../store/layout';
import { marketBadge, openDataSources } from './dataSources';
import { CSV_SOURCE_ID, csvStore } from '../data/csv';
import { FormulaSource, looksLikeFormula } from '../data/formula';
import { csvBadge, openCsvImport } from './csvImport';

export interface SymbolSearchOptions {
  storage: KeyValueStorage;
  currentSource: () => string;
  onPick: (sourceId: string, meta: SymbolMeta) => void;
  /** Dialog title; "Symbol search" when left out. */
  title?: string;
}

/** The '최근' tab: symbols opened from this dialog, newest first (synced with the other settings). */
const RECENT = '__recent';
const RECENT_KEY = 'scandle.search.recent';
const RECENT_MAX = 30;
interface RecentEntry {
  source: string;
  meta: SymbolMeta;
}
function readRecent(): RecentEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as unknown;
    return Array.isArray(raw) ? raw.filter((e): e is RecentEntry => !!e && typeof e.source === 'string' && !!e.meta && typeof e.meta.symbol === 'string') : [];
  } catch {
    return [];
  }
}
function writeRecent(list: RecentEntry[]): void {
  try {
    if (list.length) localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_MAX)));
    else localStorage.removeItem(RECENT_KEY);
  } catch {
    /* storage full */
  }
}
function rememberRecent(source: string, meta: SymbolMeta): void {
  const rest = readRecent().filter((e) => !(e.source === source && e.meta.symbol === meta.symbol));
  writeRecent([{ source, meta }, ...rest]);
}

/** Waits this long after the last keystroke before asking a provider's search API. */
const REMOTE_DEBOUNCE_MS = 450;

export function createSymbolSearch(options: SymbolSearchOptions) {
  const modal = createModal(options.title ?? '종목 검색', { className: 'modal-search' });
  let sourceId = options.currentSource();
  let symbols: SymbolMeta[] = [];
  let results: SymbolMeta[] = [];
  /** On the '최근' tab, the source of each result. */
  let resultSources: string[] = [];
  let active = 0;
  let remoteTimer: ReturnType<typeof setTimeout> | null = null;
  let remoteSeq = 0;

  const input = h('input', {
    class: 'search-input',
    type: 'text',
    placeholder: '검색 (예: BTC, ETHUSDT, AAPL, 005930)',
    autocomplete: 'off',
    spellcheck: 'false',
    'aria-label': '종목',
  }) as HTMLInputElement;
  const tabs = h('div', { class: 'seg', role: 'tablist' });
  const list = h('div', { class: 'result-list', role: 'listbox' });
  const status = h('div', { class: 'result-status' });

  modal.body.append(
    h('div', { class: 'search-row' }, h('span', { class: 'search-icon', html: ICONS.search }), input),
    h(
      'div',
      { class: 'search-sources' },
      h('span', { class: 'muted' }, '거래소'),
      tabs,
      h('button', { class: 'btn small btn-ghost', type: 'button', onclick: () => openDataSources(sourceId === RECENT ? options.currentSource() : sourceId) }, '데이터 소스'),
      h('button', { class: 'btn small btn-ghost', type: 'button', title: 'CSV 파일로 내 OHLCV 데이터 불러오기', onclick: () => (modal.close(), openCsvImport()) }, 'CSV 가져오기'),
    ),
    list,
    status,
  );

  const source = (): DataSource => getSource(sourceId === RECENT ? options.currentSource() : sourceId);

  const renderTabs = () => {
    tabs.replaceChildren(
      h(
        'button',
        {
          class: `seg-btn${sourceId === RECENT ? ' active' : ''}`,
          role: 'tab',
          title: '이 창에서 열어 본 종목',
          'aria-selected': String(sourceId === RECENT),
          onclick: () => {
            sourceId = RECENT;
            renderTabs();
            render();
            input.focus();
          },
        },
        '최근',
      ),
      ...SOURCES.map((s) =>
        h(
          'button',
          {
            class: `seg-btn${s.id === sourceId ? ' active' : ''}`,
            role: 'tab',
            title: `${s.name}: ${sourceMarkets(s).join(', ')}${s.auth ? (hasKey(s) ? ' (키 저장됨)' : ' (무료 키 필요)') : ''}`,
            'aria-selected': String(s.id === sourceId),
            onclick: () => {
              sourceId = s.id;
              renderTabs();
              void loadList();
              input.focus();
            },
          },
          s.name,
          s.auth && !hasKey(s) ? h('span', { class: 'key-mark', 'aria-label': 'needs a key' }, 'key') : null,
        ),
      ),
    );
  };

  const showResults = (items: SymbolMeta[], sources: string[] = []) => {
    results = items;
    resultSources = sources;
    active = Math.min(active, Math.max(0, results.length - 1));
    const fallbackMarket = sourceMarkets(source()).length === 1 ? sourceMarkets(source())[0] : undefined;
    list.replaceChildren(
      ...results.map((s, i) => {
        const market = s.market ?? fallbackMarket;
        return h(
          'div',
          {
            class: `result${i === active ? ' active' : ''}`,
            role: 'option',
            'aria-selected': String(i === active),
            onmousedown: (e: MouseEvent) => {
              e.preventDefault();
              pick(i);
            },
            onmousemove: () => {
              if (active !== i) {
                active = i;
                highlight();
              }
            },
          },
          h(
            'span',
            { class: 'result-main' },
            h('span', { class: 'result-symbol' }, s.symbol),
            h('span', { class: 'result-name muted' }, s.name ?? (s.market === 'stock' || s.market === 'etf' ? displayName(s) : `${s.base} / ${s.quote}`)),
          ),
          h(
            'span',
            { class: 'result-side' },
            sources[i] ? h('span', { class: 'result-exchange muted' }, getSource(sources[i]).name) : s.exchange ? h('span', { class: 'result-exchange muted' }, s.exchange) : null,
            sourceId === CSV_SOURCE_ID || sources[i] === CSV_SOURCE_ID ? csvBadge() : market ? marketBadge(market) : null,
            sourceId === RECENT
              ? h('button', {
                  class: 'icon-btn tiny result-remove',
                  type: 'button',
                  title: '기록에서 지우기',
                  'aria-label': `${s.symbol} 기록에서 지우기`,
                  html: ICONS.close,
                  onmousedown: (e: MouseEvent) => {
                    e.preventDefault();
                    e.stopPropagation();
                    writeRecent(readRecent().filter((x) => !(x.source === sources[i] && x.meta.symbol === s.symbol)));
                    render();
                  },
                })
              : null,
          ),
        );
      }),
    );
  };

  const renderLocal = () => {
    showResults(searchSymbols(symbols, input.value));
    if (symbols.length > 0) status.textContent = results.length === 0 ? '맞는 종목이 없습니다' : '';
    else if (sourceId === CSV_SOURCE_ID) {
      status.replaceChildren(
        h(
          'span',
          { class: 'search-need-key' },
          '가져온 데이터가 아직 없습니다.',
          h('button', { class: 'btn small btn-primary', type: 'button', onclick: () => (modal.close(), openCsvImport()) }, 'CSV 가져오기'),
        ),
      );
    }
  };

  const needKeyMessage = (s: DataSource) => {
    status.replaceChildren(
      h(
        'span',
        { class: 'search-need-key' },
        `${s.name} needs your own free API key.`,
        h('button', { class: 'btn small btn-primary', type: 'button', onclick: () => openDataSources(s.id) }, '키 추가'),
      ),
    );
  };

  /** Sources with a search API are asked as the user types; the rest filter their full list. */
  const render = () => {
    if (sourceId === RECENT) {
      const words = queryWords(input.value);
      const recent = readRecent().filter((e) => words.length === 0 || matchesAllWords(e.meta, words));
      showResults(
        recent.map((e) => e.meta),
        recent.map((e) => e.source),
      );
      status.textContent = recent.length ? '' : input.value.trim() ? '맞는 기록이 없습니다' : '아직 열어 본 종목이 없습니다. 거래소 탭에서 찾아 열면 여기에 남습니다.';
      return;
    }
    const s = source();
    // A formula (BTCUSDT/ETHUSDT) typed on any tab: one 수식 차트 result, its symbols read in that tab's source.
    const formula = getSource('formula') as FormulaSource;
    const isFormulaTab = s.id === 'formula';
    if (isFormulaTab || looksLikeFormula(input.value)) {
      if (!input.value.trim()) {
        showResults([]);
        status.textContent = '예: BTCUSDT/ETHUSDT · binance:BTCUSDT-bybit:BTCUSDT.P · (005930+000660)/2 — 거래소를 안 쓰면 보고 있는 차트의 거래소로 읽습니다';
        return;
      }
      if (remoteTimer) clearTimeout(remoteTimer);
      const seq = ++remoteSeq;
      const query = input.value;
      const fallback = isFormulaTab ? (options.currentSource() === 'formula' ? 'binance' : options.currentSource()) : s.id;
      status.textContent = '수식 확인 중...';
      remoteTimer = setTimeout(async () => {
        try {
          const found = await formula.search(query, fallback);
          if (seq !== remoteSeq) return;
          showResults(found, found.map(() => 'formula'));
          status.textContent = '';
        } catch (error) {
          if (seq !== remoteSeq) return;
          showResults([]);
          status.textContent = errorMessage(error);
        }
      }, REMOTE_DEBOUNCE_MS);
      return;
    }
    if (s.auth && !hasKey(s)) {
      showResults([]);
      needKeyMessage(s);
      return;
    }
    if (!s.search) {
      renderLocal();
      return;
    }
    if (!input.value.trim()) {
      // Sources with a search API list a short set of popular symbols; show all of them.
      showResults(symbols);
      status.textContent = '';
      return;
    }
    if (remoteTimer) clearTimeout(remoteTimer);
    const seq = ++remoteSeq;
    const query = input.value;
    status.textContent = '검색 중...';
    remoteTimer = setTimeout(async () => {
      try {
        const found = await s.search!(query);
        if (seq !== remoteSeq || s.id !== sourceId) return;
        showResults(found);
        status.textContent = found.length === 0 ? '맞는 종목이 없습니다' : '';
      } catch (error) {
        if (seq !== remoteSeq || s.id !== sourceId) return;
        showResults([]);
        status.textContent = errorMessage(error);
      }
    }, REMOTE_DEBOUNCE_MS);
  };

  const highlight = () => {
    Array.from(list.children).forEach((el, i) => {
      el.classList.toggle('active', i === active);
      el.setAttribute('aria-selected', String(i === active));
      if (i === active) (el as HTMLElement).scrollIntoView({ block: 'nearest' });
    });
  };

  const loadList = async () => {
    if (sourceId === RECENT) {
      render();
      return;
    }
    const s = source();
    symbols = [];
    remoteSeq += 1;
    list.replaceChildren();
    if (s.auth && !hasKey(s)) {
      render();
      return;
    }
    status.textContent = `Loading ${s.name} symbols...`;
    try {
      const loaded = await loadSymbols(s, options.storage);
      if (sourceId !== s.id) return;
      symbols = loaded;
      status.textContent = '';
      render();
    } catch (error) {
      if (sourceId !== s.id) return;
      status.textContent = `종목 목록을 불러오지 못했습니다: ${errorMessage(error)}`;
    }
  };

  const pick = (index: number) => {
    const meta = results[index];
    if (!meta) return;
    const from = resultSources[index] ?? sourceId;
    if (!from) return;
    modal.close();
    rememberRecent(from, meta);
    options.onPick(from, meta);
  };

  csvStore().onChange(() => {
    if (modal.isOpen() && sourceId === CSV_SOURCE_ID) void loadList();
  });

  // A key saved in the Data sources dialog takes effect right away.
  keyStore().onChange(() => {
    if (!modal.isOpen()) return;
    renderTabs();
    void loadList();
  });

  input.addEventListener('input', () => {
    active = 0;
    render();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      active = Math.min(results.length - 1, active + 1);
      highlight();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      active = Math.max(0, active - 1);
      highlight();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      pick(active);
    }
  });

  return {
    open(initialQuery = '') {
      const current = options.currentSource();
      // Opened with nothing typed: the recent symbols first, when there are any.
      const next = !initialQuery && readRecent().length ? RECENT : current;
      const sourceChanged = next !== sourceId || symbols.length === 0 || current === CSV_SOURCE_ID;
      sourceId = next;
      input.value = initialQuery;
      active = 0;
      renderTabs();
      modal.open();
      if (sourceChanged) void loadList();
      else render();
      requestAnimationFrame(() => {
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      });
    },
    close: () => modal.close(),
    isOpen: () => modal.isOpen(),
  };
}
