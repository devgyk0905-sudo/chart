import { ANALYSIS_INDICATORS, registerAnalysisIndicators } from './chart/analysis';
import { FEATURE_FLAGS, isOn as isFeatureOn, watchFlags } from './features/flags';
import { init, type Chart, type DeepPartial, type Overlay, type OverlayEvent, type Styles } from 'klinecharts';
import { APP } from './config';
import { createDataLoader } from './chart/loader';
import { getIndicatorDef, registerCustomIndicators } from './chart/indicators';
import { DRAWING_TOOLS, defaultFibExtLevels, defaultFibLevels, defaultFibLog, saveDefaultFibLog, registerCustomOverlays, saveDefaultFibExtLevels, saveDefaultFibLevels, saveDefaultFibSlots, slotsOf, defaultFibSlots, type FibSlot, setSelectedOverlay, channelMoveStart, channelMoving, rectMoveStart, rectMoving, rectMoveEnd, isRectHandleDrag, dragKeys, lockAxis } from './chart/overlays';
import { defaultStyle, resolveStyle, saveDefaultStyle, type DrawingStyle } from './chart/drawingStyle';
import { editDrawingStyle, loadTemplates, saveTemplates } from './ui/styleEditor';
import { DrawbarGroups, FavoritesBar } from './ui/drawbarGroups';
import { EXAMPLES, NEW_SCRIPT } from './script/examples';
import { SelectionBar } from './ui/selectionBar';
import { priceDragPx } from './chart/dragSpeed';
import { GroupMarks } from './chart/groupMarks';
import { canvasStyles, hasSavedCanvas, loadCanvas, saveCanvas, type CanvasSettings } from './chart/canvasSettings';
import { openChartSettings } from './ui/canvasDialog';
import { ObjectTree, TREE_ICONS } from './ui/objectTree';
import { CHART_TYPE_LABELS, isBrickType, nextChartType, parseChartStyleChange, type ChartStyle } from './chart/chartStyle';
import { sourceForType } from './chart/bricks';
import { applyChartType, applyPriceScale, registerChartTypes } from './chart/chartStyleRender';
import { SOURCES, cachedSymbols, getSource, loadSymbols } from './data/sources';
import { starButton } from './ui/indicatorFavs';
import { rememberName } from './symbolNames';
import { createSyncButton, openSyncDialog, syncStatusText } from './sync';
import { hasNotes, onNotesChange, openMemo, setChartSnapshot } from './notes';
import { NOTES_ICON, NotesPanel } from './ui/notesPanel';
import { libraryScripts, removeFromLibrary, saveToLibrary } from './script/library';
import { backfillFor, setBackfill } from './data/backfill';
import { SeriesFeeds } from './data/feeds';
import { CSV_SOURCE_ID, csvStore } from './data/csv';
import { bindCsvDrop, setCsvImportHandler } from './ui/csvImport';
import { TIMEFRAMES, getTimeframe, type TimeframeId } from './data/timeframes';
import { loadFavorites, openTimeframeMenu } from './ui/timeframeMenu';
import type { Candle, StreamStatus, SymbolMeta } from './data/types';
import { DEFAULT_LAYOUT, LayoutStore, type DrawingFolder, type DrawingRecord, type KeyValueStorage, sanitizeDrawings, sanitizeFolders, type Layout, type Theme } from './store/layout';
import { h, ICONS, isTypingTarget } from './ui/dom';
import { createModal, promptText, topModal } from './ui/modal';
import { createSymbolSearch } from './ui/symbolSearch';
import { createIndicatorPanel, type ActiveIndicator } from './ui/indicatorPanel';
import { createChartStyleControl } from './ui/chartStyleMenu';
import { createTopbarFit, type TopbarFit } from './ui/topbarFit';
import { createFeatures, type Features } from './features';
import { displayName } from './data/search';
import { kisMarketLabel, kisName } from './data/kis';
import { keyStore } from './data/keys';
import { createDataSourcesButton } from './ui/dataSources';
import { ScriptManager, scriptApi } from './script/manager';
import { symbolContext } from './script/render';
import { scriptRows } from './ui/scriptInputs';
import type { ScriptPanel } from './ui/scriptPanel';
import type { SharedView } from './share/view';
import { createKeyCover, keyGate } from './share/keyGate';
import { createUpdateBanner } from './update';
import { CompareController, type CompareReport } from './compare/controller';
import { createComparePanel, type ComparePanel } from './compare/panel';
import { MAX_COMPARE, type CompareSymbol } from './compare/series';
import { KO_LOCALE } from './chart/locale';

const CLIPBOARD_KEY = 'scandle.drawing-clipboard';
const DRAWINGS_GROUP = 'drawings';

/** Scripts every browser starts with (names from the script examples). */
const PERSONAL_DEFAULT_SCRIPTS = ['RSI Divergence Indicator'];

/** What a drawing keeps in its overlay's extendData. */
interface DrawingExt {
  text?: string;
  hidden?: boolean;
  folder?: string;
  levels?: number[];
  style?: DrawingStyle;
  hideOn?: string[];
  locked?: boolean;
  fibLog?: boolean;
  fibSlots?: FibSlot[];
}

const ICON_LOCK = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const ICON_EYE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.5"/></svg>';
const ICON_EYE_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 6.1A10.8 10.8 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.2 3.9M6.6 6.6C3.7 8.3 2 12 2 12s3.5 6 10 6c1.7 0 3.2-.4 4.4-1"/></svg>';

/** Horseshoe magnet, like TradingView's; the strong one has sparks. */
const MAGNET_ICON =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M5 3h4v9a3 3 0 0 0 6 0V3h4v9a7 7 0 0 1-14 0z"/><path d="M5 7h4M15 7h4"/></svg>';
const MAGNET_STRONG =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M5 1.5h4v8.5a3 3 0 0 0 6 0V1.5h4V10a7 7 0 0 1-14 0z"/><path d="M5 5.5h4M15 5.5h4"/><path d="M8 19.5l-1.5 3M12 20v3M16 19.5l1.5 3"/></svg>';

const STYLED = new Set(['segment', 'parallelStraightLine', 'rectangle', 'circle', 'headShoulders', 'xabcdPattern', 'cypherPattern', 'abcdPattern', 'trianglePattern', 'threeDrivesPattern', 'textNote', 'elliottImpulse', 'elliottCorrection', 'elliottTriangle', 'elliottDoubleCombo', 'elliottTripleCombo']);

const BACKUP_FORMAT = 'kandle-drawings-backup';
const CANDLE_PANE = 'candle_pane';

const UP = '#22ab94';
const DOWN = '#f23645';

/** Grid, candle and axis colors for a theme. Embed mode uses them too. */
export function chartStyles(theme: Theme): DeepPartial<Styles> {
  const dark = theme === 'dark';
  const grid = dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)';
  const text = dark ? '#8a929e' : '#5f6873';
  const axisLine = dark ? '#262b33' : '#e3e6eb';
  return {
    grid: { horizontal: { color: grid }, vertical: { color: grid } },
    candle: {
      bar: {
        upColor: UP,
        downColor: DOWN,
        noChangeColor: text,
        upBorderColor: UP,
        downBorderColor: DOWN,
        noChangeBorderColor: text,
        upWickColor: UP,
        downWickColor: DOWN,
        noChangeWickColor: text,
      },
      priceMark: { last: { upColor: UP, downColor: DOWN } },
    },
    xAxis: { axisLine: { color: axisLine }, tickText: { color: text }, tickLine: { color: axisLine } },
    yAxis: { axisLine: { color: axisLine }, tickText: { color: text }, tickLine: { color: axisLine } },
    separator: { color: axisLine },
  };
}

function shortcutLabel(code: string): string {
  return `Alt+${code.replace(/^Key|^Digit/, '')}`;
}

/** Plain-object deep merge (b over a); arrays and other values are replaced. */
function deepMerge(a: Record<string, unknown>, b: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...a };
  for (const [k, v] of Object.entries(b)) {
    const cur = out[k];
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && cur && typeof cur === 'object' && !Array.isArray(cur) ? deepMerge(cur as Record<string, unknown>, v as Record<string, unknown>) : v;
  }
  return out;
}

export class App {
  private readonly store: LayoutStore;
  private layout: Layout;
  private chart!: Chart;
  private meta: SymbolMeta | null = null;
  private indicators: ActiveIndicator[] = [];
  private selectedDrawing: string | null = null;
  private pendingDrawing: string | null = null;
  private activeTool: string | null = null;
  private readonly drawGroups = new DrawbarGroups((overlay) => this.startTool(overlay));
  private folders: DrawingFolder[] = [];
  private readonly favBar = new FavoritesBar(this.drawGroups, (overlay) => this.startTool(overlay));
  private allLocked = (() => {
    try {
      return window.localStorage.getItem('kandle.drawings.locked') === '1';
    } catch {
      return false;
    }
  })();
  private allHidden = false;
  private canvas: CanvasSettings = loadCanvas();
  private scaleMenu: HTMLElement | null = null;
  private shownSelection: string | null = null;
  private readonly selBar = new SelectionBar({
    info: (id) => {
      const o = this.chart.getOverlays({ id })[0];
      if (!o) return null;
      const ext = (o.extendData ?? {}) as DrawingExt;
      return { name: o.name, style: resolveStyle(o.name, ext), locked: !!ext.locked };
    },
    anchor: (id) => {
      const o = this.chart.getOverlays({ id })[0];
      if (!o || o.points.length === 0) return null;
      const px = this.chart.convertToPixel(o.points, { paneId: 'candle_pane' }) as Array<{ x?: number; y?: number }>;
      const valid = px.filter((p) => typeof p.x === 'number' && typeof p.y === 'number') as Array<{ x: number; y: number }>;
      if (valid.length === 0) return null;
      const top = valid.reduce((a, b) => (b.y < a.y ? b : a));
      const xs = valid.map((p) => p.x);
      return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: top.y };
    },
    setStyle: (id, patch) => {
      const o = this.chart.getOverlays({ id })[0];
      if (!o) return;
      const ext = (o.extendData ?? {}) as DrawingExt;
      const style = { ...resolveStyle(o.name, ext), ...patch };
      saveDefaultStyle(o.name, style);
      this.patchDrawing(id, { style });
      this.selBar.refresh();
    },
    edit: (id) => void this.editDrawing(id),
    toggleLock: (id) => {
      const o = this.chart.getOverlays({ id })[0];
      if (!o) return;
      this.setDrawingLocked(id, !(o.extendData as DrawingExt | undefined)?.locked);
    },
    remove: (id) => this.chart.removeOverlay({ id }),
    arrange: (id, how) => this.arrangeDrawings(this.group.has(id) && this.group.size > 1 ? [...this.group] : [id], how),
    templates: (name) => Object.keys(loadTemplates(name)),
    applyTemplate: (id, k) => {
      const o = this.chart.getOverlays({ id })[0];
      const tpl = o ? loadTemplates(o.name)[k] : undefined;
      if (!o || !tpl) return;
      const ext = (o.extendData ?? {}) as DrawingExt;
      this.patchDrawing(id, { style: { ...resolveStyle(o.name, ext), ...tpl } });
      this.selBar.refresh();
      this.toast(`템플릿 "${k}" 적용`);
    },
    saveTemplate: (id) => {
      const o = this.chart.getOverlays({ id })[0];
      if (!o) return;
      const style = resolveStyle(o.name, (o.extendData ?? {}) as DrawingExt);
      void promptText('템플릿 이름', '').then((k) => {
        const key = k?.trim();
        if (!key) return;
        saveTemplates(o.name, { ...loadTemplates(o.name), [key]: { ...style } });
        this.toast(`템플릿 "${key}" 저장`);
      });
    },
  });
  private drawingHistory: string[] = [];
  private drawingFuture: string[] = [];
  private lastDrawingSnap: string | null = null;
  private readonly objectTree = new ObjectTree({
    // Creation order; the tree lists them newest first. Drawing order is set from the selection bar.
    items: () =>
      this.createdDrawings().map((o) => {
          const ext = (o.extendData ?? {}) as DrawingExt;
          return { id: o.id, name: o.name, hidden: !!ext.hidden, folder: ext.folder, text: ext.text, locked: !!ext.locked };
        }),
    folders: () => this.folders,
    setFolders: (folders) => {
      this.folders = folders;
      this.store.saveFolders(this.layout.source, this.layout.symbol, folders);
      this.applyDrawingVisibility();
    },
    setHidden: (id, hidden) => this.patchDrawing(id, { hidden: hidden || undefined }),
    setFolder: (id, folder) => this.patchDrawing(id, { folder }),
    setLocked: (id, locked) => this.setDrawingLocked(id, locked),
    reorder: (ids) => this.reorderDrawingList(ids),
    remove: (ids) => {
      for (const id of ids) this.chart.removeOverlay({ id });
    },
    exportAll: () => this.exportDrawings(),
    edit: (id) => void this.editDrawing(id),
    importAll: () => this.importDrawings(),
    copyAll: () => this.copyDrawings(false),
    paste: () => this.pasteDrawings(),
    importFromSymbol: () => this.openImportFromSymbol(),
    indicators: () => this.indicatorList(),
    setIndicatorHidden: (id, hidden) => this.setIndicatorHidden(id, hidden),
    deleteIndicator: (id) => this.deleteIndicator(id),
    indicatorSettings: () => this.indicatorPanel.open(),
    setGroup: (ids) => {
      this.group = new Set(ids);
      this.groupMarks?.update();
    },
    select: (id) => this.focusDrawing(id),
  });
  private magnet = localStorage.getItem('scandle.magnet') === '1';
  /** TradingView's 약한 마그넷 (snaps when near a price) or 강한 마그넷 (always snaps). */
  private magnetStrength: 'weak' | 'strong' = localStorage.getItem('scandle.magnet.strength') === 'strong' ? 'strong' : 'weak';
  private get magnetMode(): 'normal' | 'weak_magnet' | 'strong_magnet' {
    return !this.magnet ? 'normal' : this.magnetStrength === 'strong' ? 'strong_magnet' : 'weak_magnet';
  }
  private restoringDrawings = false;
  private lastPrice: number | null = null;
  /** Agent bridge, alerts, bar replay and multi-chart layouts (src/features). */
  private features!: Features;
  /** Other symbols and timeframes, for request.security and compared symbols. */
  private readonly feeds = new SeriesFeeds({ source: (id) => SOURCES.find((s) => s.id === id) });
  private compare: CompareController | null = null;

  private readonly el = {
    symbolBtn: h('button', { class: 'symbol-btn', title: '종목 검색 (아무 데서나 입력 시작)' }),
    timeframes: h('div', { class: 'seg timeframes', role: 'group', 'aria-label': '기간' }),
    // Replaces the row of timeframe buttons when the top bar is short of room.
    timeframeSelect: h('select', { class: 'tf-select', title: '기간 (Alt+1 ~ Alt+7)', 'aria-label': '기간' }),
    price: h('span', { class: 'price' }),
    status: h('span', { class: 'status', title: '실시간 데이터 연결 상태' }),
    themeBtn: h('button', { class: 'icon-btn', title: '밝게/어둡게 (Alt+L)', 'aria-label': '밝게/어둡게' }),
    drawbar: h('nav', { class: 'drawbar', 'aria-label': '드로잉 도구' }),
    chart: h('div', { class: 'chart', id: 'chart' }),
    loading: h('div', { class: 'loading', hidden: true }, h('span', { class: 'spinner' })),
    toasts: h('div', { class: 'toasts', 'aria-live': 'polite' }),
  };

  /** Covers the chart while a shared view waits to use the viewer's API key. */
  private readonly keyCover = createKeyCover();
  private readonly symbolSearch;
  private readonly indicatorPanel;
  private readonly helpModal;
  private readonly styleControl;
  private readonly compareSearch;
  private readonly comparePanel: ComparePanel;
  private topbar!: TopbarFit;

  constructor(
    private readonly root: HTMLElement,
    private readonly storage: KeyValueStorage,
    /** A chart opened from a share link; `storage` is then its temporary storage. */
    private readonly shared: SharedView | null = null,
  ) {
    this.store = new LayoutStore(storage);
    this.layout = this.store.loadLayout();
    if (!shared) {
      this.applyPersonalDefaults();
      this.moveUsDrawingsToKis();
    }
    this.symbolSearch = createSymbolSearch({
      storage,
      currentSource: () => this.layout.source,
      onPick: (sourceId, meta) => this.setSymbol(sourceId, meta),
    });
    this.indicatorPanel = createIndicatorPanel({
      list: () => this.indicators,
      add: (name) => {
        // One of each on a chart: adding it again only says so (settings change its parameters).
        if (this.indicators.some((i) => i.name === name)) {
          this.toast(`${getIndicatorDef(name)?.label ?? name}은(는) 이미 차트에 있습니다`);
          return;
        }
        this.addIndicator(name);
      },
      remove: (id) => this.removeIndicator(id),
      update: (id, params) => this.updateIndicator(id, params),
      extraActive: (rerender) =>
        this.scripts
          ? scriptRows(this.scripts, {
              rerender,
              onEdit: (id) => (this.indicatorPanel.close(), void this.openScriptEditor(id)),
              symbols: () => loadSymbols(getSource(this.layout.source), this.storage).then((list) => list.map((s) => s.symbol)),
            })
          : [],
      extraCatalog: (q, rerender) => this.scriptCatalog(q, rerender, 'mine'),
      extraCatalogEnd: (q, rerender) => this.scriptCatalog(q, rerender, 'examples'),
      favoriteScripts: (keys, q, rerender) => this.scriptCatalog(q, rerender, 'favs', keys),
      newScript: () => void this.openScriptSource(NEW_SCRIPT, '새 스크립트입니다. 작성한 뒤 Ctrl+Enter 또는 [차트에 추가]를 누르세요.'),
    });
    this.helpModal = this.buildHelp();
    this.compareSearch = createSymbolSearch({
      storage,
      title: '비교 종목',
      currentSource: () => this.layout.compare?.[this.layout.compare.length - 1]?.source ?? this.layout.source,
      onPick: (sourceId, meta) => {
        this.comparePanel.close();
        this.addCompare({ source: sourceId, symbol: meta.symbol }).then(
          ({ report, scaled }) => this.toast(`${report.symbol} 비교 중${scaled ? '. 가격 축을 퍼센트로 바꿨습니다' : ''}`),
          (error: unknown) => this.toast(error instanceof Error ? error.message : String(error), 'error'),
        );
      },
    });
    this.comparePanel = createComparePanel({
      report: () => this.compareReport(),
      remove: (item) => void this.removeCompare(item),
      search: () => this.compareSearch.open(),
    });
    this.styleControl = createChartStyleControl({
      get: () => this.chartStyle(),
      set: (change) => this.setChartStyle(change),
      hint: 'Alt+C로 다음 종류',
    });
  }

  async start(): Promise<void> {
    registerCustomIndicators();
    registerCustomOverlays();
    registerChartTypes();
    this.render();
    // Phones and computers keep their own light/dark choice (the layout itself is shared).
    const ownTheme = localStorage.getItem(this.themeKey());
    if (ownTheme === 'light' || ownTheme === 'dark') this.layout = { ...this.layout, theme: ownTheme };
    this.applyTheme(this.layout.theme, false);

    const chart = init(this.el.chart, { locale: KO_LOCALE, styles: this.layout.theme });
    if (!chart) throw new Error('Chart failed to initialise');
    this.chart = chart;
    (window as any).__chart = chart;
    (window as any).__app = this;
    this.groupMarks = new GroupMarks(chart, this.el.chart, CANDLE_PANE, () => this.group, () => this.selectedDrawing);
    this.chart.setStyles(chartStyles(this.layout.theme));
    this.applyCanvas();
    // Canvas settings that come down from the cloud after start (or change in another tab).
    const reloadCanvas = () => {
      this.canvas = loadCanvas();
      this.applyCanvas();
    };
    window.addEventListener('scandle:synced', (e) => {
      if (((e as CustomEvent<string[]>).detail ?? []).some((k) => k.includes('canvas'))) reloadCanvas();
    });
    window.addEventListener('storage', (e) => {
      if (e.key?.includes('canvas')) reloadCanvas();
    });
    this.installFreePan();
    onNotesChange(() => this.updateLegendButtons());
    this.installIndicatorButtons();
    this.installIndicatorSnap();
    this.installPhoneLayout();
    setChartSnapshot(() => this.chartPicture());
    this.chart.setOffsetRightDistance(60);
    applyChartType(this.chart, this.chartStyle().type);
    applyPriceScale(this.chart, this.chartStyle().scale);

    this.meta = await this.lookupMeta(this.layout.source, this.layout.symbol);
    this.chart.setSymbol(this.symbolInfo());
    this.chart.setPeriod(getTimeframe(this.layout.timeframe)!.period);
    // The other charts of a split screen take the main chart's canvas (background, grid, candles).
    this.features = createFeatures({ app: this, chart: this.chart, storage: this.storage, root: this.root, styles: (t) => this.paneStyles(t), background: () => this.el.chart.style.background, canvasTheme: () => this.canvasTheme(), topbar: this.topbar, shared: this.shared });
    this.chart.setDataLoader(
      this.features.wrapLoader(createDataLoader({
        resolve: () => ({ source: sourceForType(getSource(this.layout.source), this.chartStyle().type), symbol: this.layout.symbol, timeframe: this.layout.timeframe }),
        onError: (message) => this.toast(message, 'error'),
        onLoading: (loading) => {
          this.el.loading.hidden = !loading;
          if (loading) {
            // Fresh bars on their way: let them set the price range.
            clearTimeout(this.lockTimer);
            for (const ax of this.candleYAxes()) ax.setAutoCalcTickFlag(true);
          } else {
            this.refreshPriceFromChart();
            // A new symbol or timeframe opens fitted to its bars; after that the price axis stays put.
            this.lockPriceSoon();
          }
        },
        onLiveCandle: (candle) => {
          this.updatePrice(candle);
          this.features.onLiveCandle(candle);
        },
        onStreamStatus: (status) => this.setStreamStatus(status),
        held: (source) => keyGate().holds(source.id),
        onHeld: (source) => this.keyCover.show(source),
      })),
    );
    keyGate().onRelease((id) => {
      if (id === this.layout.source) void this.reloadReleased();
    });

    for (const ind of this.layout.indicators) this.addIndicator(ind.name, ind.params, false);
    // 설정 → 기능: the automatic analysis drawings follow their switches.
    registerAnalysisIndicators();
    watchFlags(() => {
      for (const f of FEATURE_FLAGS) {
        const name = ANALYSIS_INDICATORS[f.id];
        const has = this.chart.getIndicators({ name }).length > 0;
        if (isFeatureOn(f.id) && !has) this.chart.createIndicator({ name, paneId: CANDLE_PANE }, true);
        if (!isFeatureOn(f.id) && has) this.chart.removeIndicator({ name });
      }
    });
    this.initCompare();
    this.restoreDrawings();
    this.updateHeader();
    this.bindKeys();
    this.exposeForAutomation();
    this.initScripts();
    this.features.start();
    this.initDataSources();
    this.initCsvImport();
    // Warm the symbol list so search opens instantly.
    loadSymbols(getSource(this.layout.source), this.storage).catch(() => undefined);
  }

  // ---------------------------------------------------------------- layout

  private tfFavorites: TimeframeId[] = loadFavorites();

  /** Starred bar sizes, plus the current one when it is not starred, then the ▾ menu with all of them. */
  private renderTimeframeButtons(): void {
    const shown = TIMEFRAMES.filter((t) => this.tfFavorites.includes(t.id) || t.id === this.layout.timeframe);
    const buttons = shown.map((tf) => {
      const fav = this.tfFavorites.indexOf(tf.id);
      return h(
        'button',
        {
          class: `seg-btn${fav === -1 ? ' tf-extra' : ''}`,
          dataset: { tf: tf.id },
          title: fav >= 0 && fav < 9 ? `${tf.label} (Alt+${fav + 1})` : tf.label,
          onclick: () => this.setTimeframe(tf.id),
        },
        tf.label,
      );
    });
    const more: HTMLButtonElement = h('button', {
      class: 'seg-btn tf-more',
      title: '모든 봉 단위 (별표하면 위에 고정)',
      'aria-label': '모든 봉 단위',
      html: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
      onclick: () => {
        if (this.closeTfMenu) {
          this.closeTfMenu();
          this.closeTfMenu = null;
          return;
        }
        const close = openTimeframeMenu({
          anchor: more,
          current: this.layout.timeframe,
          allowed: this.allowedTimeframes(),
          favorites: this.tfFavorites,
          pick: (id) => this.setTimeframe(id),
          favoritesChanged: (ids) => {
            this.tfFavorites = ids;
            this.renderTimeframeButtons();
            this.updateHeader();
          },
        });
        this.closeTfMenu = () => {
          close();
          this.closeTfMenu = null;
        };
      },
    }) as HTMLButtonElement;
    this.el.timeframes.replaceChildren(...buttons, more);
  }

  private closeTfMenu: (() => void) | null = null;

  private render(): void {
    this.renderTimeframeButtons();
    const select = this.el.timeframeSelect;
    select.append(...TIMEFRAMES.map((tf) => h('option', { value: tf.id }, tf.label)));
    select.addEventListener('change', () => {
      this.setTimeframe(select.value as TimeframeId);
      // Back to the current one if the symbol does not have it.
      select.value = this.layout.timeframe;
    });
    this.el.symbolBtn.addEventListener('click', () => this.symbolSearch.open());
    this.el.themeBtn.addEventListener('click', () => this.toggleTheme());

    const indicatorsBtn = h(
      'button',
      { class: 'tb-btn', title: '지표 (/)', onclick: () => this.indicatorPanel.open() },
      h('span', { html: ICONS.indicators }),
      h('span', { class: 'tb-label' }, '지표'),
    );
    const imageBtn = h('button', { class: 'icon-btn', dataset: { action: 'image' }, title: '차트 스냅샷', 'aria-label': '차트 스냅샷', html: ICONS.camera, onclick: (e: Event) => this.openSnapshotMenu(e.currentTarget as HTMLElement) });
    const helpBtn = h('button', { class: 'icon-btn', title: '키보드 단축키 (?)', 'aria-label': '키보드 단축키', html: ICONS.keyboard, onclick: () => this.helpModal.open() });
    const ub = (label: string, path: string, run: () => void) =>
      h('button', { class: 'icon-btn', type: 'button', title: label, 'aria-label': label, html: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`, onclick: run });
    const undoGroup = h('div', { class: 'tb-undo' },
      ub('드로잉 되돌리기 (Ctrl+Z)', '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>', () => this.undoDrawing()),
      ub('드로잉 다시 실행 (Ctrl+Y)', '<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>', () => this.redoDrawing()),
    );
    const topbar = h(
      'header',
      { class: 'topbar' },
      h('div', { class: 'brand', title: APP.tagline }, h('span', { html: ICONS.logo }), h('span', { class: 'brand-name' }, APP.name)),
      this.el.symbolBtn,
      this.el.timeframes,
      this.el.timeframeSelect,
      undoGroup,
      this.styleControl.el,
      indicatorsBtn,
      this.comparePanel.button,
      h('div', { class: 'spacer' }),
      this.el.price,
      this.el.status,
      imageBtn,
      helpBtn,
      this.el.themeBtn,
    );
    this.topbar = createTopbarFit({ bar: topbar, timeframes: this.el.timeframes, timeframeSelect: select, watch: [this.el.price] });
    topbar.append(this.topbar.more);
    this.topbar.add(
      { id: 'chartType', el: this.styleControl.button, run: (anchor) => this.styleControl.open(anchor) },
      { id: 'indicators', el: indicatorsBtn },
      { id: 'compare', el: this.comparePanel.button },
      { id: 'image', el: imageBtn },
      { id: 'shortcuts', el: helpBtn },
      { id: 'theme', el: this.el.themeBtn },
    );

    requestAnimationFrame(() => this.favBar.place());
    window.addEventListener('resize', () => this.favBar.place());
    this.objectTree.onToggle = (open) => {
      if (open) document.dispatchEvent(new CustomEvent('kandle:side-panel', { detail: 'tree' }));
      this.updateDrawbar();
    };
    this.notesPanel.onToggle = (open) => {
      if (open) document.dispatchEvent(new CustomEvent('kandle:side-panel', { detail: 'notes' }));
      this.root.querySelector('.side-rail [data-panel="notes"]')?.classList.toggle('active', open);
    };
    this.renderDrawbar();
    const workspace = h('main', { class: 'workspace' }, this.el.drawbar, h('div', { class: 'chart-wrap' }, this.el.chart, this.el.loading, this.keyCover.el, this.favBar.el, this.selBar.el, this.renderAutoButton(), this.renderNowButton(), this.renderScaleGear()), this.objectTree.el, this.notesPanel.el, this.renderSideRail());
    this.root.replaceChildren(topbar, workspace, this.el.toasts);
  }

  private renderDrawbar(): void {
    this.drawGroups.close();
    const tools = this.drawGroups.render();
    const magnetBtn = h('button', {
      class: 'tool-btn',
      dataset: { action: 'magnet' },
      'aria-label': '마그넷',
      html: MAGNET_ICON,
      onclick: () => this.toggleMagnet(),
    });
    const magnetMore = h('button', {
      class: 'tool-more',
      title: '약한/강한 마그넷 고르기',
      'aria-label': '마그넷 종류',
      html: '<svg viewBox="0 0 6 6" width="9" height="9" aria-hidden="true"><path d="M6 0v6H0z" fill="currentColor"/></svg>',
      onclick: (e: Event) => {
        e.stopPropagation();
        this.openMagnetMenu(magnetBtn);
      },
    });
    magnetBtn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this.openMagnetMenu(magnetBtn);
    });
    const magnet = h('div', { class: 'tool-group' }, magnetBtn, magnetMore);
    this.magnetEl = magnet;
    this.el.drawbar.replaceChildren(
      h('button', { class: 'tool-btn', dataset: { action: 'cursor' }, title: '커서 (Esc)', 'aria-label': '커서', html: ICONS.cursor, onclick: () => this.cancelTool() }),
      h('div', { class: 'tool-sep' }),
      ...tools,
      h('div', { class: 'tool-sep' }),
      magnet,
      h('button', {
        class: 'tool-btn',
        dataset: { action: 'lock-all' },
        title: '모든 드로잉 잠그기 (움직이지 않게)',
        'aria-label': '모든 드로잉 잠그기',
        html: ICON_LOCK,
        onclick: () => this.setAllLocked(!this.allLocked),
      }),
      h('button', {
        class: 'tool-btn',
        dataset: { action: 'hide-all' },
        title: '모든 드로잉 숨기기/보이기',
        'aria-label': '모든 드로잉 숨기기',
        html: ICON_EYE,
        onclick: () => {
          this.allHidden = !this.allHidden;
          this.applyDrawingVisibility();
          this.renderDrawbar();
        },
      }),
      h('button', { class: 'tool-btn', dataset: { action: 'clear' }, title: '이 종목의 드로잉 모두 지우기', 'aria-label': '드로잉 모두 지우기', html: ICONS.clear, onclick: () => this.clearDrawings() }),
    );
    const eye = this.el.drawbar.querySelector('[data-action="hide-all"]');
    if (eye) eye.innerHTML = this.allHidden ? ICON_EYE_OFF : ICON_EYE;
    this.updateDrawbar();
  }

  /** TradingView-style icon column on the far right: each button opens one side panel. */
  private renderSideRail(): HTMLElement {
    document.addEventListener('kandle:side-panel', (e) => {
      if ((e as CustomEvent<string>).detail !== 'tree' && this.objectTree.open) this.objectTree.setOpen(false);
      if ((e as CustomEvent<string>).detail !== 'notes' && this.notesPanel.open) this.notesPanel.setOpen(false);
    });
    return h(
      'nav',
      { class: 'side-rail', 'aria-label': '사이드 패널' },
      h('button', {
        class: 'tool-btn',
        dataset: { panel: 'tree' },
        title: '오브젝트 트리 (드로잉 목록·폴더)',
        'aria-label': '오브젝트 트리',
        html: TREE_ICONS.layers,
        onclick: () => this.objectTree.setOpen(!this.objectTree.open),
      }),
      h('button', {
        class: 'tool-btn',
        dataset: { panel: 'notes' },
        title: '노트 모아보기 (모든 종목의 노트를 날짜별로)',
        'aria-label': '노트 모아보기',
        html: NOTES_ICON,
        onclick: () => this.notesPanel.setOpen(!this.notesPanel.open),
      }),
    );
  }

  /**
   * Phones: the chart gets the width. The right-hand panel buttons join the drawing toolbar, and
   * the legends (OHLC and indicator values) show only while a finger is on the chart.
   */
  private installPhoneLayout(): void {
    const query = window.matchMedia('(max-width: 640px)');
    const styles = this.chart.getStyles() as unknown as { candle: { tooltip: { showRule: string } }; indicator: { tooltip: { showRule: string } } };
    const desktop = { candle: styles.candle.tooltip.showRule, indicator: styles.indicator.tooltip.showRule };
    const desktopType = (styles.candle.tooltip as { showType?: string }).showType ?? 'standard';
    const apply = () => {
      const phone = query.matches;
      document.documentElement.classList.toggle('phone', phone);
      const rail = this.root.querySelector<HTMLElement>('.side-rail');
      const workspace = this.root.querySelector<HTMLElement>('.workspace');
      if (rail && workspace) {
        if (phone && rail.parentElement !== this.el.drawbar) this.el.drawbar.append(rail);
        else if (!phone && rail.parentElement === this.el.drawbar) workspace.append(rail);
      }
      this.chart.setStyles({
        // Phones: the crosshair values sit in a filled box, so drawings underneath cannot hide them.
        candle: {
          tooltip: {
            showRule: phone ? 'follow_cross' : desktop.candle,
            showType: phone ? 'rect' : desktopType,
            rect: { color: 'rgba(19,23,34,0.94)', borderColor: 'rgba(120,123,134,0.5)', borderSize: 1, borderRadius: 6, paddingLeft: 8, paddingRight: 8, paddingTop: 6, paddingBottom: 6, offsetLeft: 8, offsetTop: 8, offsetRight: 8, offsetBottom: 8, position: 'fixed' },
          },
        },
        // Phones: indicator values go into the name list at the top left (it has a background).
        indicator: { tooltip: { showRule: phone ? 'none' : desktop.indicator } },
      } as never);
      this.legendBox?.toggleAttribute('hidden', phone);
      if (phone) {
        this.setDrawbarFolded(localStorage.getItem('scandle.drawbar.folded') === '1');
        this.renderUndoBar();
      } else this.root.classList.remove('drawbar-folded');
      this.renderPhoneLegend(true);
      window.dispatchEvent(new Event('resize'));
    };
    query.addEventListener('change', apply);
    this.chart.subscribeAction('onCrosshairChange', (d: unknown) => {
      if (!query.matches) return;
      const c = d as { x?: number; dataIndex?: number } | undefined;
      let i = c?.dataIndex;
      if (typeof i !== 'number' && typeof c?.x === 'number') {
        const pt = this.chart.convertFromPixel([{ x: c.x, y: 0 }], { paneId: CANDLE_PANE }) as Array<{ dataIndex?: number }>;
        i = pt[0]?.dataIndex;
      }
      this.phoneCrossIndex = typeof i === 'number' ? i : null;
      this.paintPhoneLegendValues();
    });
    this.el.chart.addEventListener('touchend', (e) => {
      if (e.touches.length > 0 || this.phoneCrossIndex === null) return;
      this.phoneCrossIndex = null;
      this.paintPhoneLegendValues();
    });
    // The watchlist adds its button to the rail after start-up; wait for it before moving the rail.
    setTimeout(apply, 0);
    setTimeout(apply, 1500);
  }

  /** 노트 모아보기: every symbol's notes by day; a note's symbol opens its chart. */
  private readonly notesPanel = new NotesPanel(
    () => ({ source: this.layout.source, symbol: this.layout.symbol }),
    (source, symbol) => document.dispatchEvent(new CustomEvent('scandle:open-symbol', { detail: { source, symbol } })),
  );

  private updateDrawbar(): void {
    this.el.drawbar.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === this.activeTool));
    this.el.drawbar.querySelector('[data-action="cursor"]')?.classList.toggle('active', this.activeTool === null);
    this.el.drawbar.querySelector('[data-action="magnet"]')?.classList.toggle('active', this.magnet);
    this.renderMagnet();
    this.el.drawbar.querySelector('[data-action="lock-all"]')?.classList.toggle('active', this.allLocked);
    this.el.drawbar.querySelector('[data-action="hide-all"]')?.classList.toggle('active', this.allHidden);
    this.favBar.setActive(this.activeTool);
    // No floating toolbar while a drawing is still being placed: it would catch the clicks.
    const sel = this.pendingDrawing === null ? this.selectedDrawing : null;
    if (this.shownSelection !== sel) {
      this.shownSelection = sel;
      this.selBar.show(sel);
    }
    this.root.querySelector('.side-rail [data-panel="tree"]')?.classList.toggle('active', this.objectTree.open);
    const del = this.el.drawbar.querySelector<HTMLButtonElement>('[data-action="delete"]');
    if (del) del.disabled = this.selectedDrawing === null;
    const gear = this.el.drawbar.querySelector<HTMLButtonElement>('[data-action="settings"]');
    if (gear) gear.disabled = this.selectedDrawing === null;
  }

  /**
   * Two small buttons left of the symbol in the chart legend: the symbol's memo and notes (filled
   * when it has some), and folding the list of indicators on the price pane.
   */
  private legendFolded = localStorage.getItem('scandle.legend.folded') === '1';
  /** Phones: the drawing toolbar folds away to give the chart its width; a tab at the left edge opens it again. */
  private drawbarTab: HTMLElement | null = null;
  private setDrawbarFolded(folded: boolean): void {
    localStorage.setItem('scandle.drawbar.folded', folded ? '1' : '');
    this.root.classList.toggle('drawbar-folded', folded);
    if (!this.drawbarTab) {
      this.drawbarTab = h('button', { class: 'drawbar-tab', type: 'button' });
      this.drawbarTab.addEventListener('click', () => this.setDrawbarFolded(!this.root.classList.contains('drawbar-folded')));
      this.el.chart.parentElement?.append(this.drawbarTab);
    }
    this.drawbarTab.title = folded ? '도구 모음 펴기' : '도구 모음 접기';
    this.drawbarTab.setAttribute('aria-label', this.drawbarTab.title);
    // One left-pointing arrow; CSS turns it around when folded, so the turn animates.
    if (!this.drawbarTab.firstChild) this.drawbarTab.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 6l-6 6 6 6"/></svg>';
    // The toolbar's width slides (CSS); the chart is resized every frame so it follows smoothly.
    const until = performance.now() + 620;
    const step = () => {
      this.chart.resize();
      if (performance.now() < until) requestAnimationFrame(step);
      else window.dispatchEvent(new Event('resize'));
    };
    requestAnimationFrame(step);
  }

  /** Phones: undo and redo for drawings, at the chart's bottom left (no keyboard there). */
  private undoBar: HTMLElement | null = null;
  private renderUndoBar(): void {
    if (this.undoBar) return;
    const btn = (label: string, path: string, run: () => void) =>
      h('button', { class: 'ub-btn', type: 'button', title: label, 'aria-label': label, html: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`, onclick: run });
    this.undoBar = h('div', { class: 'undo-bar' },
      btn('드로잉 되돌리기', '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>', () => this.undoDrawing()),
      btn('드로잉 다시 실행', '<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>', () => this.redoDrawing()),
    );
    for (const ev of ['pointerdown', 'mousedown', 'touchstart'] as const) this.undoBar.addEventListener(ev, (e) => e.stopPropagation());
    this.el.chart.parentElement?.append(this.undoBar);
  }

  /**
   * Phones: the indicator names stay listed at the top left of the chart, as in TradingView's app.
   * Tapping one shows its buttons (hide, settings, source, delete); the ^ button folds the list.
   */
  private phoneLegend: HTMLElement | null = null;
  private phoneLegendSel: string | null = null;
  private phoneLegendSig = '';
  private renderPhoneLegend(force = false): void {
    if (!document.documentElement.classList.contains('phone')) {
      this.phoneLegend?.remove();
      this.phoneLegend = null;
      return;
    }
    if (!this.phoneLegend) {
      this.phoneLegend = h('div', { class: 'phone-legend' });
      for (const ev of ['pointerdown', 'mousedown', 'touchstart'] as const) this.phoneLegend.addEventListener(ev, (e) => e.stopPropagation());
      this.el.chart.parentElement?.append(this.phoneLegend);
      force = true;
    }
    const list = this.indicatorList();
    const folded = localStorage.getItem('scandle.phoneLegend.folded') === '1';
    this.phoneHead ??= h('div', { class: 'pl-head' });
    const sig = JSON.stringify([list, folded, this.phoneLegendSel]);
    if (!force && sig === this.phoneLegendSig) return;
    this.phoneLegendSig = sig;
    const icon = (path: string) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
    const act = (label: string, html: string, run: () => void) =>
      h('button', { class: 'pl-btn', type: 'button', title: label, 'aria-label': label, html, onclick: (e: Event) => { e.stopPropagation(); run(); } });
    const rows = folded ? [] : list.map((ind) => {
      const sel = this.phoneLegendSel === ind.id;
      const isScript = !!this.scripts?.scriptOfIndicator(ind.id);
      return h(
        'div',
        { class: `pl-row${sel ? ' sel' : ''}${ind.hidden ? ' off' : ''}`, onclick: () => { this.phoneLegendSel = sel ? null : ind.id; this.renderPhoneLegend(); } },
        h('span', { class: 'pl-name' }, ind.name),
        h('span', { class: 'pl-vals', dataset: { id: ind.id } }),
        ...(sel
          ? [
              act(ind.hidden ? '보이기' : '숨기기', ind.hidden ? ICON_EYE_OFF : ICON_EYE, () => this.setIndicatorHidden(ind.id, !ind.hidden)),
              act('설정', icon('<path d="M10.33 4.32c.43-1.76 2.92-1.76 3.35 0a1.72 1.72 0 0 0 2.57 1.07c1.54-.94 3.31.83 2.37 2.37a1.72 1.72 0 0 0 1.06 2.57c1.76.43 1.76 2.92 0 3.35a1.72 1.72 0 0 0-1.07 2.57c.94 1.54-.83 3.31-2.37 2.37a1.72 1.72 0 0 0-2.57 1.06c-.43 1.76-2.92 1.76-3.35 0a1.72 1.72 0 0 0-2.57-1.07c-1.54.94-3.31-.83-2.37-2.37a1.72 1.72 0 0 0-1.06-2.57c-1.76-.43-1.76-2.92 0-3.35a1.72 1.72 0 0 0 1.07-2.57c-.94-1.54.83-3.31 2.37-2.37 1 .61 2.3.07 2.57-1.06z"/><circle cx="12" cy="12" r="3"/>'), () => this.indicatorPanel.open()),
              ...(isScript ? [act('소스 코드', icon('<path d="M8 7l-5 5 5 5M16 7l5 5-5 5"/>'), () => this.onIndicatorButton(ind.id, 'ind-source'))] : []),
              act('지우기', ICONS.trash, () => {
                if (!window.confirm(`"${ind.name}" 지표를 지울까요?`)) return;
                this.phoneLegendSel = null;
                this.deleteIndicator(ind.id);
                this.renderPhoneLegend(true);
              }),
            ]
          : []),
      );
    });
    const foldBtn = h('button', {
      class: 'pl-fold',
      type: 'button',
      title: folded ? '지표 목록 펴기' : '지표 목록 접기',
      'aria-label': folded ? '지표 목록 펴기' : '지표 목록 접기',
      html: icon(folded ? '<path d="M6 9l6 6 6-6"/>' : '<path d="M6 15l6-6 6 6"/>'),
      onclick: () => {
        localStorage.setItem('scandle.phoneLegend.folded', folded ? '' : '1');
        this.phoneLegendSel = null;
        this.renderPhoneLegend();
      },
    });
    if (list.length === 0) this.phoneLegend.replaceChildren(this.phoneHead);
    else this.phoneLegend.replaceChildren(this.phoneHead, ...rows, foldBtn);
    this.paintPhoneHead();
    this.paintPhoneLegendValues();
  }

  /**
   * Phones: TradingView's heading at the chart's top left — name, code and timeframe, then the
   * price with its change from the previous bar's close.
   */
  private phoneHead: HTMLElement | null = null;
  private paintPhoneHead(): void {
    const el = this.phoneHead;
    if (!el || !document.documentElement.classList.contains('phone')) return;
    const data = this.chart.getDataList();
    const last = data[data.length - 1];
    const prev = data[data.length - 2];
    const precision = this.meta?.pricePrecision ?? 2;
    const code = this.meta?.symbol ?? this.layout.symbol;
    const name = this.meta?.name && this.meta.name !== code ? this.meta.name : this.meta ? displayName(this.meta) : code;
    const tf = getTimeframe(this.layout.timeframe)?.label ?? '';
    const parts: HTMLElement[] = [
      h('div', { class: 'pl-head-name' }, h('b', {}, name), h('span', { class: 'muted' }, ` ${name === code ? '' : `${code} · `}${tf}`)),
    ];
    if (last) {
      const base = prev?.close ?? last.open;
      const diff = last.close - base;
      const pct = base ? (diff / base) * 100 : 0;
      const cls = diff >= 0 ? 'up' : 'down';
      const sign = diff >= 0 ? '+' : '';
      parts.push(
        h(
          'div',
          { class: `pl-head-price ${cls}` },
          h('span', { class: 'pl-head-last' }, last.close.toLocaleString(undefined, { minimumFractionDigits: precision, maximumFractionDigits: precision })),
          h('span', {}, ` ${sign}${diff.toLocaleString(undefined, { minimumFractionDigits: precision, maximumFractionDigits: precision })} (${sign}${pct.toFixed(2)}%)`),
        ),
      );
    }
    // Same colour and size as the price axis labels, so it follows the canvas settings.
    const tick = (this.chart.getStyles() as unknown as { yAxis: { tickText: { color: string; size: number } } }).yAxis.tickText;
    const box = this.phoneLegend ?? el;
    box.style.setProperty('--pl-head-color', tick.color);
    box.style.setProperty('--pl-head-size', `${tick.size}px`);
    el.replaceChildren(...parts);
  }

  /** Keeps the crosshair's price box just below the name list. */
  private phoneRectTop = -1;
  private placePhoneRect(): void {
    if (!this.phoneLegend) return;
    const top = Math.round(this.phoneLegend.offsetTop + this.phoneLegend.offsetHeight + 6);
    if (top === this.phoneRectTop) return;
    this.phoneRectTop = top;
    this.chart.setStyles({ candle: { tooltip: { rect: { offsetTop: top } } } } as never);
  }

  /** The crosshair bar's indicator values next to each name (cleared when the finger lifts). */
  private phoneCrossIndex: number | null = null;
  private paintPhoneLegendValues(): void {
    if (!this.phoneLegend) return;
    const idx = this.phoneCrossIndex;
    const fallback = (this.chart.getStyles() as unknown as { indicator: { lines: Array<{ color: string }> } }).indicator.lines;
    for (const el of this.phoneLegend.querySelectorAll<HTMLElement>('.pl-vals')) {
      const ind = idx === null ? undefined : (this.chart.getIndicators({ id: el.dataset.id }) as unknown as Array<{ result: Array<Record<string, unknown>>; figures: Array<{ key: string; title?: string; type?: string }>; styles?: { lines?: Array<{ color?: string }> } }>)[0];
      const row = ind?.result?.[idx ?? -1];
      if (!ind || !row) {
        el.replaceChildren();
        continue;
      }
      let li = 0;
      const parts: HTMLElement[] = [];
      for (const f of ind.figures ?? []) {
        const lineIndex = f.type === undefined || f.type === 'line' ? li++ : -1;
        const v = row[f.key];
        if (typeof v !== 'number' || !Number.isFinite(v)) continue;
        const own = lineIndex >= 0 ? ind.styles?.lines?.[lineIndex]?.color : undefined;
        const color = own ?? (lineIndex >= 0 && !this.scripts?.scriptOfIndicator(el.dataset.id ?? '') ? fallback[lineIndex % fallback.length]?.color : undefined);
        const abs = Math.abs(v);
        const text = v.toLocaleString(undefined, { maximumFractionDigits: abs >= 1000 ? 1 : abs >= 1 ? 2 : 4 });
        parts.push(h('span', { class: 'pl-val', style: color ? `color:${color}` : '' }, f.title ? `${f.title.replace(/[:：]\s*$/, '')} ${text}` : text));
      }
      el.replaceChildren(...parts);
    }
    this.placePhoneRect();
  }

  private legendBox: HTMLElement | null = null;
  private legendShift = 0;
  private updateLegendButtons(): void {
    const has = hasNotes(this.layout.source, this.layout.symbol);
    const host = this.chart.getDom(CANDLE_PANE, 'main');
    if (host) {
      const st = (this.chart.getStyles() as unknown as { candle: { tooltip: { offsetLeft: number; offsetTop: number; title: { show: boolean; size: number; marginTop: number; marginBottom: number }; legend: { size: number; marginTop: number } } } }).candle.tooltip;
      if (!this.legendBox) {
        const btn = (id: string, title: string) => h('button', { class: 'legend-btn', type: 'button', title, 'aria-label': title, dataset: { id }, onclick: () => this.onLegendFeature(id) });
        this.legendBox = h('div', { class: 'legend-btns' }, btn('notes', '간단메모'), btn('fold', '지표 목록 접기/펴기'));
        this.legendBox.addEventListener('pointerdown', (e) => e.stopPropagation());
        this.legendBox.addEventListener('mousedown', (e) => e.stopPropagation());
        // Move the legend text right, to make room for the buttons.
        this.legendShift = 44;
        this.chart.setStyles({ candle: { tooltip: { offsetLeft: st.offsetLeft + this.legendShift } } } as never);
      }
      if (this.legendBox.parentElement !== host) host.append(this.legendBox);
      const titleH = st.title.show ? st.title.marginTop + st.title.size + st.title.marginBottom : 0;
      this.legendBox.style.left = `${st.offsetLeft - this.legendShift}px`;
      this.legendBox.style.top = `${st.offsetTop + titleH + st.legend.marginTop - 3}px`;
      const [notes, fold] = this.legendBox.children as unknown as HTMLElement[];
      notes.innerHTML = `<svg viewBox="0 0 14 14" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="M3 1.5h5.5l2.5 2.5v8.5H3z M8.5 1.5v2.5h2.5 M5 7h4 M5 9.5h3"/></svg>`;
      notes.classList.toggle('on', has);
      fold.innerHTML = `<svg viewBox="0 0 14 14" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${this.legendFolded ? 'M5 3.5l3.5 3.5-3.5 3.5' : 'M3.5 5l3.5 3.5 3.5-3.5'}"/></svg>`;
    }
    this.applyLegendFold();
  }

  /** Folding swaps each price-pane indicator's legend for an empty one, and puts the original back on unfolding. */
  private legendOriginals = new Map<string, unknown>();
  private legendTimer = 0;
  private applyLegendFold(): void {
    const empty = Object.assign(() => ({ name: '', calcParamsText: '', legends: [], features: [] }), { folded: true });
    for (const ind of this.chart.getIndicators({ paneId: CANDLE_PANE })) {
      const current = (ind as unknown as { createTooltipDataSource?: unknown }).createTooltipDataSource as { folded?: boolean } | undefined;
      if (this.legendFolded && !current?.folded) {
        this.legendOriginals.set(ind.id, current ?? null);
        this.chart.overrideIndicator({ id: ind.id, createTooltipDataSource: empty } as never);
      } else if (!this.legendFolded && current?.folded) {
        this.chart.overrideIndicator({ id: ind.id, createTooltipDataSource: this.legendOriginals.get(ind.id) ?? null } as never);
        this.legendOriginals.delete(ind.id);
      }
    }
    // Script indicators are recreated when their script runs again; keep them folded.
    clearInterval(this.legendTimer);
    if (this.legendFolded) this.legendTimer = window.setInterval(() => this.applyLegendFold(), 1500);
  }

  /**
   * TradingView's buttons after each indicator's name in the legend: hide/show, settings, source
   * (scripts), delete. Hidden indicators are remembered per indicator.
   */
  // Hidden indicators are kept by name and settings (engine ids change on every load).
  private hiddenKeys = new Set<string>(JSON.parse(localStorage.getItem('scandle.ind.hidden2') ?? '[]') as string[]);
  private indicatorKey(id: string): string | null {
    const scriptId = this.scripts?.scriptOfIndicator(id);
    if (scriptId) return `script:${scriptId}`;
    const ind = this.indicators.find((i) => i.id === id);
    return ind ? `${ind.name}(${ind.params.join(',')})` : null;
  }
  private isIndicatorHidden(id: string): boolean {
    const key = this.indicatorKey(id);
    if (!key) return false;
    return this.hiddenKeys.has(key);
  }
  private minimizedPanes = new Set<string>();
  private installIndicatorButtons(): void {
    // Text glyphs (icon_font) draw where they are clicked; the engine's path icons do not line up.
    // All four drawn from one icon font (sc-icons, a Tabler subset) so they are the same size;
    // the eye is open while the indicator shows and closed while it is hidden.
    this.chart.setStyles({ indicator: { tooltip: { features: this.indicatorFeatures(false) } } } as never);
    void document.fonts?.load('14px sc-icons').then(() => this.chart.resize(), () => undefined);
    this.chart.subscribeAction('onIndicatorTooltipFeatureClick', (data: unknown) => {
      const d = data as { indicator?: { id: string; name: string }; feature?: { id?: string } };
      if (d.indicator && d.feature?.id) this.onIndicatorButton(d.indicator.id, d.feature.id);
    });
    window.setInterval(() => {
      this.applyHiddenIndicators();
      this.renderPhoneLegend();
    }, 1500);
  }

  private indicatorFeatures(hidden: boolean): unknown[] {
    const icon = (id: string, code: string) => ({
      id, position: 'middle', type: 'icon_font', size: 14, color: '#8a929e', activeColor: '#e6e8ec',
      backgroundColor: 'transparent', activeBackgroundColor: 'rgba(128,128,128,0.28)', borderRadius: 3,
      paddingLeft: 3, paddingRight: 3, paddingTop: 3, paddingBottom: 3, marginLeft: 2, marginRight: 0, marginTop: 0, marginBottom: 0,
      content: { family: 'sc-icons', code },
    });
    return [icon('ind-eye', hidden ? '\uf7ec' : '\uea9a'), icon('ind-settings', '\ueb20'), icon('ind-source', '\uea77'), icon('ind-delete', '\ueb55')];
  }

  /** Built-in indicators and scripts on the chart, named as in the legend. */
  private indicatorList(): Array<{ id: string; name: string; hidden: boolean }> {
    const out: Array<{ id: string; name: string; hidden: boolean }> = [];
    for (const ind of this.indicators) out.push({ id: ind.id, name: ind.params.length ? `${ind.name} (${ind.params.join(', ')})` : ind.name, hidden: this.isIndicatorHidden(ind.id) });
    for (const ind of this.chart.getIndicators()) {
      const scriptId = this.scripts?.scriptOfIndicator(ind.id);
      if (!scriptId) continue;
      out.push({ id: ind.id, name: this.scripts!.get(scriptId)?.title ?? '스크립트', hidden: this.isIndicatorHidden(ind.id) });
    }
    return out;
  }

  private applyHiddenIndicators(): void {
    const panes = new Map<string, boolean>();
    for (const ind of this.chart.getIndicators()) {
      const hide = this.isIndicatorHidden(ind.id);
      if (ind.visible === hide) {
        this.chart.overrideIndicator({ id: ind.id, visible: !hide } as never);
        this.chart.overrideIndicator({ id: ind.id, styles: { tooltip: { features: this.indicatorFeatures(hide) } } } as never);
      }
      if (ind.paneId !== CANDLE_PANE) panes.set(ind.paneId, (panes.get(ind.paneId) ?? true) && hide);
    }
    // A lower pane whose indicators are all hidden folds away instead of leaving an empty strip.
    for (const [paneId, allHidden] of panes) {
      if (allHidden === this.minimizedPanes.has(paneId)) continue;
      if (allHidden) this.minimizedPanes.add(paneId);
      else this.minimizedPanes.delete(paneId);
      this.chart.setPaneOptions({ id: paneId, state: allHidden ? 'minimize' : 'normal' } as never);
    }
  }

  setIndicatorHidden(id: string, hidden: boolean): void {
    const key = this.indicatorKey(id);
    if (!key) return;
    if (hidden) this.hiddenKeys.add(key);
    else this.hiddenKeys.delete(key);
    localStorage.setItem('scandle.ind.hidden2', JSON.stringify([...this.hiddenKeys]));
    this.applyHiddenIndicators();
    this.objectTree.refresh();
    this.renderPhoneLegend();
  }

  /** Removes an indicator from the chart, whether built in or a script. */
  deleteIndicator(id: string): void {
    const key = this.indicatorKey(id);
    if (key && this.hiddenKeys.delete(key)) localStorage.setItem('scandle.ind.hidden2', JSON.stringify([...this.hiddenKeys]));
    const scriptId = this.scripts?.scriptOfIndicator(id);
    if (scriptId) this.scripts!.remove(scriptId);
    else this.removeIndicator(id);
    this.indicatorPanel.refresh();
    this.objectTree.refresh();
  }

  private onIndicatorButton(indicatorId: string, button: string): void {
    const scriptId = this.scripts?.scriptOfIndicator(indicatorId) ?? null;
    if (button === 'ind-eye') this.setIndicatorHidden(indicatorId, !this.isIndicatorHidden(indicatorId));
    else if (button === 'ind-settings') this.indicatorPanel.open();
    else if (button === 'ind-source') {
      if (scriptId) void this.openScriptEditor(scriptId);
      else this.toast('내장 지표라 소스 코드가 없습니다. 설정은 톱니바퀴로 바꿉니다.');
    } else if (button === 'ind-delete') this.deleteIndicator(indicatorId);
  }

  private onLegendFeature(id: string): void {
    if (id === 'notes') {
      const btn = this.legendBox?.querySelector<HTMLElement>('[data-id="notes"]');
      if (btn) openMemo(this.layout.source, this.layout.symbol, btn);
    } else if (id === 'fold') {
      this.legendFolded = !this.legendFolded;
      localStorage.setItem('scandle.legend.folded', this.legendFolded ? '1' : '0');
      this.updateLegendButtons();
    }
  }

  private updateHeader(): void {
    if (this.meta) rememberName(this.layout.source, this.meta.symbol, this.meta.name);
    const source = getSource(this.layout.source);
    this.el.symbolBtn.replaceChildren(
      h('span', { html: ICONS.search, class: 'symbol-icon' }),
      h('span', { class: 'symbol-name' }, this.meta ? displayName(this.meta) : this.layout.symbol),
      h('span', { class: 'symbol-source muted' }, source.id === 'kis' && this.meta ? `${this.layout.symbol} · ${kisMarketLabel(this.meta)}` : source.name),
    );
    // Legend title: the name for Korean stocks and the Korean timeframe label (KLineChart would print 1W).
    const title = source.id === 'kis' && this.meta ? `${displayName(this.meta)} ${this.layout.symbol}` : this.layout.symbol;
    this.chart.setStyles({ candle: { tooltip: { title: { template: `${title.replace(/[{}]/g, '')} · ${getTimeframe(this.layout.timeframe)?.label ?? ''}` } } } });
    this.updateLegendButtons();
    const allowed = this.allowedTimeframes();
    this.el.timeframes.querySelectorAll<HTMLButtonElement>('[data-tf]').forEach((b) => {
      const on = b.dataset.tf === this.layout.timeframe;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
      b.disabled = !allowed.includes(b.dataset.tf as TimeframeId);
    });
    for (const option of this.el.timeframeSelect.options) option.disabled = !allowed.includes(option.value as TimeframeId);
    this.el.timeframeSelect.value = this.layout.timeframe;
    // The symbol button may be squeezed, so a longer name does not always resize it.
    this.topbar.schedule();
    document.title = `${this.layout.symbol} ${getTimeframe(this.layout.timeframe)?.label ?? ''} chart - ${APP.name}`;
  }

  // ---------------------------------------------------------------- symbol + timeframe

  /** Uses the cached symbol list when present, otherwise asks the exchange about one symbol. */
  private async lookupMeta(sourceId: string, symbol: string): Promise<SymbolMeta | null> {
    const source = getSource(sourceId);
    const cached = cachedSymbols(source, this.storage)?.find((s) => s.symbol === symbol);
    if (cached) return cached;
    // Some keyed sources look a symbol up with the key.
    if (keyGate().holds(sourceId)) return null;
    try {
      return await Promise.race([
        source.getSymbol(symbol),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
      ]);
    } catch {
      return null;
    }
  }

  /** Loads the main chart after the user let its keyed source load. */
  private async reloadReleased(): Promise<void> {
    const { source, symbol } = this.layout;
    const meta = await this.lookupMeta(source, symbol);
    // A symbol picked meanwhile has loaded already.
    if (this.layout.source !== source || this.layout.symbol !== symbol) return;
    if (meta) this.meta = meta;
    this.chart.setSymbol(this.symbolInfo());
    this.updateHeader();
  }

  private symbolInfo() {
    return {
      ticker: this.layout.symbol,
      pricePrecision: this.meta?.pricePrecision ?? 2,
      volumePrecision: this.meta?.volumePrecision ?? 4,
    };
  }

  /** Timeframes the current symbol can be shown in. Imported data only goes up from its own. */
  private allowedTimeframes(sourceId = this.layout.source, symbol = this.layout.symbol): readonly TimeframeId[] {
    return getSource(sourceId).timeframesFor?.(symbol) ?? TIMEFRAMES.map((tf) => tf.id);
  }

  setSymbol(sourceId: string, meta: SymbolMeta): void {
    if (sourceId === this.layout.source && meta.symbol === this.layout.symbol) return;
    this.cancelTool();
    this.removeAllDrawingsFromChart();
    // Imported data only goes up from its own timeframe; switch to one it has.
    const allowed = this.allowedTimeframes(sourceId, meta.symbol);
    const timeframe = allowed.includes(this.layout.timeframe) || allowed.length === 0 ? this.layout.timeframe : allowed[0];
    const periodChanged = timeframe !== this.layout.timeframe;
    this.layout = { ...this.layout, source: sourceId, symbol: meta.symbol, timeframe };
    if (periodChanged) {
      this.chart.setPeriod(getTimeframe(timeframe)!.period);
      this.renderTimeframeButtons();
    }
    this.meta = meta;
    this.lastPrice = null;
    this.el.price.textContent = '';
    this.persistLayout();
    this.autoFitPrice();
    this.chart.setSymbol(this.symbolInfo());
    this.restoreDrawings();
    this.updateHeader();
  }

  setTimeframe(id: TimeframeId): void {
    if (id === this.layout.timeframe) return;
    const tf = getTimeframe(id);
    if (!tf) return;
    if (!this.allowedTimeframes().includes(id)) {
      this.toast(`${this.meta ? displayName(this.meta) : this.layout.symbol}은(는) ${this.allowedTimeframes().map((t) => getTimeframe(t)!.label).join(', ')}로만 볼 수 있습니다`, 'error');
      return;
    }
    this.cancelTool();
    this.layout = { ...this.layout, timeframe: id };
    this.persistLayout();
    this.renderTimeframeButtons();
    this.autoFitPrice();
    this.chart.setPeriod(tf.period);
    this.applyDrawingVisibility();
    this.updateHeader();
  }

  // ---------------------------------------------------------------- indicators

  addIndicator(name: string, params?: number[], persist = true): string | null {
    const def = getIndicatorDef(name);
    const pane = def?.pane ?? 'sub';
    const calcParams = params ?? def?.defaults ?? [];
    const id =
      pane === 'main'
        ? this.chart.createIndicator({ name, calcParams, paneId: CANDLE_PANE }, true)
        : this.chart.createIndicator({ name, calcParams }, false);
    if (!id) {
      this.toast(`${name} 지표를 쓸 수 없습니다`, 'error');
      return null;
    }
    const created = this.chart.getIndicators({ id })[0];
    if (pane === 'sub' && created) this.chart.setPaneOptions({ id: created.paneId, height: 90 });
    if (pane === 'main' && this.legendFolded) this.applyLegendFold();
    this.indicators.push({ id, name, pane, params: [...((created?.calcParams as number[] | undefined) ?? calcParams)] });
    if (persist) this.persistIndicators();
    this.indicatorPanel.refresh();
    return id;
  }

  removeIndicator(id: string): void {
    queueMicrotask(() => this.objectTree.refresh());
    this.chart.removeIndicator({ id });
    this.indicators = this.indicators.filter((i) => i.id !== id);
    this.persistIndicators();
  }

  updateIndicator(id: string, params: number[]): void {
    const ind = this.indicators.find((i) => i.id === id);
    if (!ind) return;
    ind.params = [...params];
    this.chart.overrideIndicator({ name: ind.name, id, calcParams: ind.params });
    this.persistIndicators();
  }

  private persistIndicators(): void {
    this.layout = { ...this.layout, indicators: this.indicators.map((i) => ({ name: i.name, params: i.params, pane: i.pane })) };
    this.persistLayout();
  }

  // ---------------------------------------------------------------- drawings

  private overlayHandlers() {
    return {
      // Keep the chosen drawing order even under the pointer (the engine would lift a hovered one).
      fixedZLevel: true,
      onDrawEnd: (e: OverlayEvent<unknown>) => {
        void this.finishDrawing(e.overlay);
      },
      onPressedMoveStart: (e: OverlayEvent<unknown>) => {
        // Ctrl: copy once the drawing actually moves (a Ctrl+click only picks it).
        this.pendingCopy = dragKeys.ctrl ? { e: { ...e, overlay: { ...e.overlay, points: e.overlay.points.map((p) => ({ ...p })) } } as OverlayEvent<unknown>, x: e.x ?? 0, y: e.y ?? 0 } : null;
        if (e.overlay.name === 'parallelStraightLine') channelMoveStart(e as never);
        else if (e.overlay.name === 'rectangle' && rectMoveStart(e as never)) this.screenMove = null;
        else this.startScreenMove(e);
        this.startGroupMove(e);
        return false;
      },
      onPressedMoving: (e: OverlayEvent<unknown>) => {
        const pc = this.pendingCopy;
        if (pc && Math.hypot((e.x ?? 0) - pc.x, (e.y ?? 0) - pc.y) > 3) {
          this.pendingCopy = null;
          this.copyBeforeDrag(pc.e);
        }
        if (e.overlay.name === 'parallelStraightLine') channelMoving(e as never);
        else if (isRectHandleDrag(e.overlay.id)) rectMoving(e as never);
        else this.screenMoving(e);
        this.groupMoving(e);
        return false;
      },
      onPressedMoveEnd: (e: OverlayEvent<unknown>) => {
        this.pendingCopy = null;
        rectMoveEnd(e.overlay.id);
        this.groupMove = null;
        this.screenMove = null;
        this.saveDrawings();
      },
      onRemoved: (e: OverlayEvent<unknown>) => {
        if (this.selectedDrawing === e.overlay.id) this.selectedDrawing = null;
        if (this.pendingDrawing === e.overlay.id) {
          this.pendingDrawing = null;
          this.activeTool = null;
        }
        this.updateDrawbar();
        // The engine fires this before it drops the overlay from its list.
        setTimeout(() => this.saveDrawings(), 0);
      },
      onClick: (e: OverlayEvent<unknown>) => {
        // Ctrl+click picks several drawings (as Ctrl+click in the object tree); a plain click on a
        // drawing outside the picked ones starts over.
        const id = e.overlay.id;
        if (dragKeys.ctrl) {
          const next = new Set(this.group);
          if (next.size === 0 && this.lastSelectedDrawing && this.lastSelectedDrawing !== id) next.add(this.lastSelectedDrawing);
          if (next.has(id) && next.size > 1) next.delete(id);
          else next.add(id);
          this.setDrawingGroup([...next]);
        } else if (!this.group.has(id)) this.setDrawingGroup([]);
        return false;
      },
      onSelected: (e: OverlayEvent<unknown>) => {
        setSelectedOverlay(e.overlay.id);
        this.selectedDrawing = e.overlay.id;
        this.objectTree.setSelected(e.overlay.id);
        this.updateDrawbar();
      },
      onDeselected: (e: OverlayEvent<unknown>) => {
        if (this.selectedDrawing === e.overlay.id) {
          this.selectedDrawing = null;
          setSelectedOverlay(null);
          this.objectTree.setSelected(null);
          // A plain click on empty chart lets go of the picked drawings too.
          setTimeout(() => {
            if (!this.selectedDrawing && !dragKeys.ctrl && this.group.size > 0) this.setDrawingGroup([]);
          }, 0);
        }
        this.updateDrawbar();
      },
      onDoubleClick: (e: OverlayEvent<unknown>) => {
        void this.editDrawing(e.overlay.id);
      },
    };
  }

  /**
   * Object tree click: centres the drawing on screen and selects it, so its points can be
   * dragged right away (KLineChart only offers selection by clicking the drawing itself).
   */
  private focusDrawing(id: string): void {
    const o = this.chart.getOverlays({ id })[0];
    if (!o) return;
    const times = o.points.map((p) => p.timestamp).filter((t): t is number => typeof t === 'number');
    if (times.length > 0) {
      const mid = (Math.min(...times) + Math.max(...times)) / 2;
      const bars = this.chart.getDataList();
      // Snap to a loaded bar so the scroll lands exactly; fall back to the raw time.
      const bar = bars.reduce<number | null>((best, b) => (best === null || Math.abs(b.timestamp - mid) < Math.abs(best - mid) ? b.timestamp : best), null);
      const target = bar ?? mid;
      this.chart.scrollToTimestamp(target, 0);
      const px = this.chart.convertToPixel([{ timestamp: target, value: 0 }], { paneId: 'candle_pane' });
      const x = (Array.isArray(px) ? px[0] : px)?.x;
      const width = this.chart.getSize('candle_pane', 'main')?.width ?? this.chart.getSize('candle_pane')?.width;
      if (typeof x === 'number' && typeof width === 'number') this.chart.scrollByDistance(width / 2 - x, 200);
    }
    if (!o.visible) return;
    const store = (this.chart as unknown as { getChartStore?: () => { setClickOverlayInfo: (...a: unknown[]) => void } }).getChartStore?.();
    if (!store) return;
    store.setClickOverlayInfo(
      { paneId: 'candle_pane', overlay: o, figureType: 'none', figureIndex: -1, figure: null },
      (sel: Overlay) => sel.onSelected?.({ overlay: sel, chart: this.chart } as never),
      (des: Overlay) => des.onDeselected?.({ overlay: des, chart: this.chart } as never),
    );
  }

  /** Drawings picked together in the object tree (Ctrl/Shift+click); dragging one moves them all. */
  private group = new Set<string>();
  private lastSelectedDrawing: string | null = null;
  private groupMarks: GroupMarks | null = null;
  private pendingCopy: { e: OverlayEvent<unknown>; x: number; y: number } | null = null;
  private groupMove: { lead: { x: number; y: number }; others: Array<{ id: string; px: Array<{ x: number; y: number }> }> } | null = null;

  private toPixels(points: ReadonlyArray<unknown>): Array<{ x: number; y: number }> {
    const px = this.chart.convertToPixel(points as never, { paneId: CANDLE_PANE });
    return ((Array.isArray(px) ? px : [px]) as Array<{ x?: number; y?: number }>).map((p) => ({ x: p.x ?? NaN, y: p.y ?? NaN }));
  }

  /**
   * Dragging a drawing by its body (not a point) moves it by the same distance on screen. The engine
   * moves every point by the same price change, which on a log scale bends the drawing: lines get
   * steeper or flatter and boxes taller or shorter.
   */
  private screenMove: { id: string; px: Array<{ x: number; y: number }>; m0: { x: number; y: number } } | null = null;
  private startScreenMove(e: OverlayEvent<unknown>): void {
    this.screenMove = null;
    const key = (e.figure as { key?: string } | undefined)?.key ?? '';
    if (key.includes('point') || e.overlay.points.length < 2 || typeof e.x !== 'number' || typeof e.y !== 'number') return;
    const px = this.toPixels(e.overlay.points);
    if (!px.every((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y))) return;
    this.screenMove = { id: e.overlay.id, px, m0: { x: e.x, y: e.y } };
  }

  private screenMoving(e: OverlayEvent<unknown>): void {
    const m = this.screenMove;
    if (!m || m.id !== e.overlay.id || typeof e.x !== 'number' || typeof e.y !== 'number') return;
    const [dx, dy] = lockAxis(e.x - m.m0.x, e.y - m.m0.y);
    const pts = this.chart.convertFromPixel(m.px.map((p) => ({ x: p.x + dx, y: p.y + dy })), { paneId: CANDLE_PANE });
    const list = (Array.isArray(pts) ? pts : [pts]) as Array<{ timestamp?: number; value?: number }>;
    if (list.every((p) => typeof p.timestamp === 'number' && typeof p.value === 'number')) this.chart.overrideOverlay({ id: e.overlay.id, points: list as never });
  }

  /**
   * Ctrl+drag by the body (TradingView): a copy stays where the drawing was and the dragged one
   * becomes the new drawing (newest in the list, in front).
   */
  private copyBeforeDrag(e: OverlayEvent<unknown>): void {
    const o = e.overlay;
    const key = (e.figure as { key?: string } | undefined)?.key ?? '';
    if (o.lock || o.currentStep !== -1 || o.groupId !== DRAWINGS_GROUP || key.includes('point') || key.startsWith('ch_') || key.startsWith('rc_')) return;
    const ext = JSON.parse(JSON.stringify(o.extendData ?? null)) as DrawingExt | null;
    const top = Math.max(0, ...this.chart.getOverlays({ groupId: DRAWINGS_GROUP }).map((x) => x.zLevel ?? 0).filter((z) => z < 1e6));
    const id = this.chart.createOverlay({
      name: o.name,
      groupId: DRAWINGS_GROUP,
      zLevel: o.zLevel,
      points: o.points.map((p) => ({ ...p })),
      ...(ext ? { extendData: ext } : {}),
      visible: o.visible,
      mode: this.magnetMode,
      ...this.overlayHandlers(),
    });
    if (typeof id !== 'string') return;
    // The copy left behind takes the original's place in the list; the dragged one is the new one.
    const seq = this.drawingSeq.get(o.id);
    this.drawingSeq.delete(o.id);
    if (seq !== undefined) this.drawingSeq.set(id, seq);
    this.noteCreated(id);
    this.noteCreated(o.id);
    this.chart.overrideOverlay({ id: o.id, zLevel: top + 1 } as never);
  }

  private startGroupMove(e: OverlayEvent<unknown>): void {
    this.groupMove = null;
    const key = (e.figure as { key?: string } | undefined)?.key ?? '';
    // Dragging a point or a channel handle reshapes that drawing only.
    if (this.group.size < 2 || !this.group.has(e.overlay.id) || key.includes('point') || key.startsWith('ch_')) return;
    const lead = this.toPixels(e.overlay.points.slice(0, 1))[0];
    if (!lead || !Number.isFinite(lead.x)) return;
    const others: Array<{ id: string; px: Array<{ x: number; y: number }> }> = [];
    for (const id of this.group) {
      if (id === e.overlay.id) continue;
      const o = this.chart.getOverlays({ id })[0];
      if (!o || o.lock) continue;
      others.push({ id, px: this.toPixels(o.points) });
    }
    this.groupMove = { lead, others };
  }

  private groupMoving(e: OverlayEvent<unknown>): void {
    const g = this.groupMove;
    if (!g) return;
    const now = this.toPixels(e.overlay.points.slice(0, 1))[0];
    if (!now || !Number.isFinite(now.x)) return;
    const dx = now.x - g.lead.x;
    const dy = now.y - g.lead.y;
    for (const o of g.others) {
      const pts = this.chart.convertFromPixel(o.px.map((p) => ({ x: p.x + dx, y: p.y + dy })), { paneId: CANDLE_PANE });
      const list = (Array.isArray(pts) ? pts : [pts]) as Array<{ timestamp?: number; value?: number }>;
      if (list.every((p) => typeof p.timestamp === 'number' && typeof p.value === 'number')) this.chart.overrideOverlay({ id: o.id, points: list as never });
    }
  }

  /**
   * The look a new drawing starts with: the last style used for this tool (and, for Fibonacci, the
   * saved level grid), set from the first click so the drawing never shows the engine's own colors
   * while it is being drawn.
   */
  private initialExt(name: string): DrawingExt | undefined {
    const ext: DrawingExt = {};
    if (name === 'fibRetracement' || name === 'fibExtension') {
      ext.fibSlots = defaultFibSlots(name);
      ext.levels = ext.fibSlots.filter((x) => x.on).map((x) => x.level).sort((a, b) => a - b);
      ext.fibLog = defaultFibLog();
      ext.style = defaultStyle(name);
    } else if (STYLED.has(name)) ext.style = defaultStyle(name);
    return Object.keys(ext).length ? ext : undefined;
  }

  startTool(overlayName: string): void {
    this.cancelTool();
    const initial = this.initialExt(overlayName);
    const top = Math.max(0, ...this.chart.getOverlays({ groupId: DRAWINGS_GROUP }).map((o) => o.zLevel ?? 0).filter((z) => z < 1e6));
    const id = this.chart.createOverlay({
      name: overlayName,
      groupId: DRAWINGS_GROUP,
      zLevel: top + 1,
      mode: this.magnetMode,
      ...(initial ? { extendData: initial } : {}),
      ...this.overlayHandlers(),
    });
    if (typeof id !== 'string') {
      this.toast(`${overlayName} 드로잉 도구를 쓸 수 없습니다`, 'error');
      return;
    }
    this.noteCreated(id);
    this.pendingDrawing = id;
    this.activeTool = overlayName;
    this.patchIndicatorSnap();
    const face = this.el.drawbar.querySelector<HTMLElement>(`[data-tool="${overlayName}"]`);
    this.drawGroups.noteUsed(overlayName);
    if (!face) this.renderDrawbar();
    this.updateDrawbar();
  }

  cancelTool(): void {
    const pending = this.pendingDrawing;
    this.pendingDrawing = null;
    this.activeTool = null;
    if (pending) {
      const overlay = this.chart?.getOverlays({ id: pending })[0];
      if (overlay && overlay.currentStep !== -1) this.chart.removeOverlay({ id: pending });
    }
    this.updateDrawbar();
  }

  private async finishDrawing(overlay: Overlay): Promise<void> {
    if (this.pendingDrawing === overlay.id) {
      this.pendingDrawing = null;
      this.activeTool = null;
      this.updateDrawbar();
    }
    if (overlay.name === 'textNote' && !(overlay.extendData as { text?: string } | undefined)?.text) {
      const text = await promptText('텍스트 메모');
      if (!text) {
        this.chart.removeOverlay({ id: overlay.id });
        return;
      }
      this.setExtendData(overlay.id, { ...((overlay.extendData ?? {}) as DrawingExt), text });
    }
    const ext = { ...((this.chart.getOverlays({ id: overlay.id })[0]?.extendData ?? overlay.extendData ?? {}) as DrawingExt) };
    let changed = false;
    if ((overlay.name === 'fibRetracement' || overlay.name === 'fibExtension') && !ext.levels && !ext.fibSlots) {
      // New Fibonacci drawings take the saved level grid and look (TradingView's 기본 설정).
      ext.fibSlots = defaultFibSlots(overlay.name);
      ext.levels = ext.fibSlots.filter((x) => x.on).map((x) => x.level).sort((a, b) => a - b);
      ext.fibLog = defaultFibLog();
      if (!ext.style) ext.style = defaultStyle(overlay.name);
      changed = true;
    }
    if (STYLED.has(overlay.name) && !ext.style) {
      ext.style = defaultStyle(overlay.name);
      changed = true;
    }
    if (changed) this.setExtendData(overlay.id, ext);
    if (this.allLocked) this.chart.overrideOverlay({ id: overlay.id, lock: true });
    this.saveDrawings();
  }

  /** Opens the settings dialog of a drawing (double-click, the gear button or the object tree). */
  async editDrawing(id: string): Promise<void> {
    const overlay = this.chart.getOverlays({ id })[0];
    if (!overlay) return;
    const ext = (overlay.extendData ?? {}) as DrawingExt;
    const name = overlay.name;
    const levels = ext.levels ?? (name === 'fibExtension' ? defaultFibExtLevels() : name === 'fibRetracement' ? defaultFibLevels() : undefined);
    const result = await editDrawingStyle(name, resolveStyle(name, ext), {
      levels,
      text: ext.text,
      points: overlay.points
        .filter((p) => typeof p.timestamp === 'number' && typeof p.value === 'number')
        .map((p) => ({ timestamp: p.timestamp as number, value: p.value as number })),
      hideOn: ext.hideOn,
      precision: this.meta?.pricePrecision,
      fibLog: ext.fibLog,
      fibSlots: name === 'fibRetracement' || name === 'fibExtension' ? slotsOf(name, ext) : undefined,
    });
    if (!result) return;
    if (name === 'textNote' && result.text === '') {
      this.chart.removeOverlay({ id });
      return;
    }
    const next: DrawingExt = { ...ext, style: result.style, hideOn: result.hideOn.length > 0 ? result.hideOn : undefined };
    if (result.levels) next.levels = result.levels;
    if (result.fibLog !== undefined) next.fibLog = result.fibLog || undefined;
    if (result.fibSlots) next.fibSlots = result.fibSlots;
    if (name === 'textNote' && result.text) next.text = result.text;
    if (result.makeDefault) {
      saveDefaultStyle(name, result.style);
      if (result.levels && name === 'fibRetracement') saveDefaultFibLevels(result.levels);
      if (result.fibLog !== undefined) saveDefaultFibLog(result.fibLog);
      if (result.levels && name === 'fibExtension') saveDefaultFibExtLevels(result.levels);
      if (result.fibSlots) saveDefaultFibSlots(name, result.fibSlots);
    }
    this.setExtendData(id, next);
    if (result.points) this.chart.overrideOverlay({ id, points: result.points });
    this.applyDrawingVisibility();
    this.saveDrawings();
    this.selBar.refresh();
  }





  deleteSelected(): void {
    const id = this.selectedDrawing;
    if (!id) return;
    // Several picked together (Ctrl+click on the chart or in the list) go together.
    const ids = this.group.has(id) && this.group.size > 1 ? [...this.group] : [id];
    for (const x of ids) this.chart.removeOverlay({ id: x });
    this.setDrawingGroup([]);
  }

  /** The drawings picked together, shown in the object tree too. */
  private setDrawingGroup(ids: string[]): void {
    this.group = new Set(ids);
    this.objectTree.showGroup(ids);
    this.groupMarks?.update();
  }

  clearDrawings(): void {
    const count = this.chart.getOverlays({ groupId: DRAWINGS_GROUP }).length;
    if (count === 0) return;
    if (!window.confirm(`Remove all ${count} drawings on ${this.layout.symbol}?`)) return;
    this.chart.removeOverlay({ groupId: DRAWINGS_GROUP });
  }

  toggleMagnet(on = !this.magnet, strength = this.magnetStrength): void {
    this.magnet = on;
    this.magnetStrength = strength;
    localStorage.setItem('scandle.magnet', on ? '1' : '0');
    localStorage.setItem('scandle.magnet.strength', strength);
    for (const o of this.chart.getOverlays({ groupId: DRAWINGS_GROUP })) {
      this.chart.overrideOverlay({ id: o.id, mode: this.magnetMode });
    }
    this.renderMagnet();
    this.updateDrawbar();
  }

  /** TradingView's 인디케이터에 스냅: drawing points stick to indicator lines on the price pane. */
  private snapIndicators = localStorage.getItem('scandle.magnet.indicators') === '1';
  private snapPatched = false;

  /**
   * Wraps the engine's point placement (while drawing and while dragging a point) once: after the
   * engine places a point, it moves to the nearest indicator value on that bar when one is close.
   */
  private installIndicatorSnap(): void {
    window.setInterval(() => this.patchIndicatorSnap(), 1000);
  }

  private patchIndicatorSnap(): void {
    {
      if (this.snapPatched) return;
      const any = this.chart?.getOverlays()[0];
      if (!any) return;
      const proto = Object.getPrototypeOf(any) as Record<string, (...a: unknown[]) => unknown>;
      const app = this;
      for (const method of ['stepDrawingModeEventMoveForDrawing', 'eventPressedPointMove']) {
        const original = proto[method];
        if (typeof original !== 'function') continue;
        proto[method] = function (this: { points: Array<{ dataIndex?: number; value?: number }> }, ...args: unknown[]) {
          const out = original.apply(this, args);
          const self = this as unknown as { currentStep: number };
          const index = typeof args[1] === 'number' ? args[1] : self.currentStep - 1;
          const pointer = args[0] as { value?: number } | undefined;
          if (app.snapIndicators && index >= 0 && this.points[index]) app.snapPointToIndicators(this.points[index], pointer?.value);
          return out;
        };
      }
      this.snapPatched = true;
    }
  }

  /** Moves a drawing point onto the nearest indicator value on its bar, if within 14 px of the pointer. */
  private snapPointToIndicators(point: { dataIndex?: number; value?: number }, pointerValue?: number): void {
    const i = point.dataIndex;
    const raw = pointerValue ?? point.value;
    if (typeof i !== 'number' || typeof raw !== 'number') return;
    const px = (v: number) => ((this.chart.convertToPixel({ dataIndex: i, value: v }, { paneId: CANDLE_PANE }) as { y?: number }).y ?? NaN);
    const y = px(raw);
    let best: number | null = null;
    let bestD = 14;
    for (const ind of this.chart.getIndicators({ paneId: CANDLE_PANE })) {
      if (!ind.visible) continue;
      const row = (ind.result as unknown[])[Math.round(i)] as Record<string, unknown> | undefined;
      if (!row || typeof row !== 'object') continue;
      for (const v of Object.values(row)) {
        if (typeof v !== 'number' || !Number.isFinite(v)) continue;
        const d = Math.abs(px(v) - y);
        if (d < bestD) {
          bestD = d;
          best = v;
        }
      }
    }
    if (best !== null) point.value = best;
  }

  private magnetEl: HTMLElement | null = null;
  private renderMagnet(): void {
    const btn = this.magnetEl?.querySelector('[data-action="magnet"]');
    if (!btn) return;
    btn.innerHTML = this.magnetStrength === 'strong' ? MAGNET_STRONG : MAGNET_ICON;
    (btn as HTMLElement).title = `마그넷: ${this.magnetStrength === 'strong' ? '강한' : '약한'} 마그넷 ${this.magnet ? '켜짐' : '꺼짐'} (Alt+M)`;
  }

  private openMagnetMenu(anchor: HTMLElement): void {
    document.querySelector('.magnet-menu')?.remove();
    const item = (strength: 'weak' | 'strong', label: string, icon: string, hint: string) =>
      h('button', {
        class: `tool-flyout-item${this.magnet && this.magnetStrength === strength ? ' active' : ''}`,
        title: hint,
        onclick: () => {
          const same = this.magnet && this.magnetStrength === strength;
          this.toggleMagnet(!same, strength);
          menu.remove();
        },
      }, h('span', { class: 'tool-flyout-icon', html: icon }), h('span', { class: 'tool-flyout-label' }, label));
    const snapSwitch = h('input', { type: 'checkbox', class: 'switch', checked: this.snapIndicators }) as HTMLInputElement;
    snapSwitch.addEventListener('change', () => {
      this.snapIndicators = snapSwitch.checked;
      localStorage.setItem('scandle.magnet.indicators', this.snapIndicators ? '1' : '0');
      this.renderMagnet();
    });
    const menu = h('div', { class: 'tool-flyout magnet-menu', role: 'menu' },
      item('weak', '약한 마그넷', MAGNET_ICON, '점이 봉의 시가·고가·저가·종가 가까이 있을 때만 붙습니다'),
      item('strong', '강한 마그넷', MAGNET_STRONG, '점이 항상 가장 가까운 시가·고가·저가·종가에 붙습니다'),
      h('div', { class: 'magnet-sep' }),
      h('label', { class: 'magnet-snap', title: '드로잉 점을 가격 영역의 지표 선(이평선 등) 가까이 가져가면 그 선에 붙습니다' }, h('span', {}, '인디케이터에 스냅'), snapSwitch),
    );
    const r = anchor.getBoundingClientRect();
    menu.style.left = `${r.right + 6}px`;
    menu.style.top = `${r.top - 6}px`;
    document.body.append(menu);
    const close = (e: Event) => {
      if (!menu.contains(e.target as Node) && e.target !== anchor) {
        menu.remove();
        document.removeEventListener('pointerdown', close, true);
      }
    };
    setTimeout(() => document.addEventListener('pointerdown', close, true));
  }

  /** Creation order of drawings (the engine keeps them sorted by drawing order instead). */
  private drawingSeq = new Map<string, number>();
  private nextDrawingSeq = 0;
  private noteCreated(id: unknown): void {
    if (typeof id === 'string' && !this.drawingSeq.has(id)) this.drawingSeq.set(id, this.nextDrawingSeq++);
  }

  private setDrawingLocked(id: string, locked: boolean): void {
    if (!this.chart.getOverlays({ id })[0]) return;
    this.patchDrawing(id, { locked: locked || undefined });
    this.chart.overrideOverlay({ id, lock: locked || this.allLocked });
    this.selBar.refresh();
    this.objectTree.refresh();
  }

  /**
   * Object tree drag: the list order (newest first) of the drawings shown. Drawings not shown (in
   * a collapsed folder) keep their places; the drawing order on the chart does not change.
   */
  private reorderDrawingList(idsNewestFirst: string[]): void {
    const all = this.createdDrawings().map((o) => o.id);
    const shown = new Set(idsNewestFirst.filter((id) => all.includes(id)));
    const queue = [...idsNewestFirst].filter((id) => shown.has(id)).reverse();
    const next = all.map((id) => (shown.has(id) ? queue.shift()! : id));
    this.drawingSeq.clear();
    this.nextDrawingSeq = 0;
    for (const id of next) this.noteCreated(id);
    this.saveDrawings();
  }

  /** Finished drawings, oldest first. */
  private createdDrawings() {
    const seq = (id: string) => this.drawingSeq.get(id) ?? Number.MAX_SAFE_INTEGER;
    return this.chart
      .getOverlays({ groupId: DRAWINGS_GROUP })
      .filter((o) => o.currentStep === -1)
      .map((o, i) => ({ o, i }))
      .sort((a, b) => seq(a.o.id) - seq(b.o.id) || a.i - b.i)
      .map((x) => x.o);
  }

  /** Finished drawings, back to front (zLevel, then creation order). */
  private orderedDrawings() {
    return this.chart
      .getOverlays({ groupId: DRAWINGS_GROUP })
      .filter((o) => o.currentStep === -1)
      .map((o, i) => ({ o, i }))
      .sort((a, b) => (a.o.zLevel ?? 0) - (b.o.zLevel ?? 0) || a.i - b.i)
      .map((x) => x.o);
  }

  /** Puts drawings in this back-to-front order and saves it. */
  private setDrawingOrder(ids: string[]): void {
    ids.forEach((id, i) => this.chart.overrideOverlay({ id, zLevel: i + 1 } as never));
    this.saveDrawings();
  }

  /**
   * TradingView's 맨 앞으로 / 앞으로 / 뒤로 / 맨 뒤로 for the given drawings (several move together,
   * keeping their own order).
   */
  arrangeDrawings(ids: string[], how: 'front' | 'forward' | 'backward' | 'back'): void {
    const order = this.orderedDrawings().map((o) => o.id);
    const moving = new Set(ids.filter((id) => order.includes(id)));
    if (moving.size === 0) return;
    let next: string[];
    if (how === 'front' || how === 'back') {
      const rest = order.filter((id) => !moving.has(id));
      const picked = order.filter((id) => moving.has(id));
      next = how === 'front' ? [...rest, ...picked] : [...picked, ...rest];
    } else {
      next = [...order];
      const step = how === 'forward' ? 1 : -1;
      const idx = next.map((id, i) => (moving.has(id) ? i : -1)).filter((i) => i >= 0);
      for (const i of step > 0 ? idx.reverse() : idx) {
        const j = i + step;
        if (j < 0 || j >= next.length || moving.has(next[j])) continue;
        [next[i], next[j]] = [next[j], next[i]];
      }
    }
    this.setDrawingOrder(next);
  }

  /** In creation order (oldest first); `z` keeps the drawing order where it differs. */
  private serializeDrawings(): DrawingRecord[] {
    const rank = new Map(this.orderedDrawings().map((o, i) => [o.id, i + 1]));
    return this.createdDrawings().map((o, i) => {
        const record: DrawingRecord = {
          name: o.name,
          points: o.points
            .filter((p) => typeof p.timestamp === 'number' && typeof p.value === 'number')
            .map((p) => ({ timestamp: p.timestamp as number, value: p.value as number })),
        };
        const ext = (o.extendData ?? {}) as DrawingExt;
        if (ext.text) record.text = ext.text;
        if (ext.hidden) record.hidden = true;
        if (ext.folder) record.folder = ext.folder;
        if (ext.levels) record.levels = ext.levels;
        if (ext.style) record.style = ext.style;
        if (ext.hideOn && ext.hideOn.length > 0) record.hideOn = ext.hideOn;
        if (ext.locked) record.locked = true;
        if (ext.fibLog) record.fibLog = true;
        const z = rank.get(o.id);
        if (z !== undefined && z !== i + 1) record.z = z;
        return record;
      });
  }

  private saveDrawings(): void {
    if (this.restoringDrawings || !this.chart) return;
    const drawings = this.serializeDrawings();
    const snap = JSON.stringify(drawings);
    if (snap !== this.lastDrawingSnap) {
      if (this.lastDrawingSnap !== null) {
        this.drawingHistory.push(this.lastDrawingSnap);
        if (this.drawingHistory.length > 100) this.drawingHistory.shift();
      }
      this.drawingFuture = [];
      this.lastDrawingSnap = snap;
    }
    this.store.saveDrawings(this.layout.source, this.layout.symbol, drawings);
    this.objectTree.refresh();
  }

  /**
   * Copy and paste between symbols (TradingView's Ctrl+C / Ctrl+V): the selected drawing, or every
   * drawing with its folders from the object tree. The copy is kept in this browser, so it survives
   * switching symbols or reloading.
   */
  private copyDrawings(selectedOnly: boolean): void {
    // All drawings come from storage, so a chart whose prices failed to load can still be copied.
    let drawings = selectedOnly ? this.serializeDrawings() : this.store.loadDrawings(this.layout.source, this.layout.symbol);
    if (selectedOnly) {
      const ids = this.createdDrawings().map((o) => o.id);
      const i = ids.indexOf(this.selectedDrawing ?? '');
      drawings = i >= 0 ? [drawings[i]] : [];
    }
    if (drawings.length === 0) {
      this.toast('복사할 드로잉이 없습니다');
      return;
    }
    const used = new Set(drawings.map((d) => d.folder).filter(Boolean));
    const clip = { drawings, folders: this.folders.filter((f) => used.has(f.id)), from: `${this.meta ? displayName(this.meta) : this.layout.symbol}` };
    try {
      window.localStorage.setItem(CLIPBOARD_KEY, JSON.stringify(clip));
    } catch {
      this.toast('브라우저 저장 공간이 부족해 복사하지 못했습니다', 'error');
      return;
    }
    this.toast(`드로잉 ${drawings.length}개를 복사했습니다. 다른 종목에서 Ctrl+V 또는 오브젝트 트리의 붙여넣기`);
  }

  private loadClipboard(): { drawings: DrawingRecord[]; folders: DrawingFolder[]; from: string } | null {
    try {
      const raw = JSON.parse(window.localStorage.getItem(CLIPBOARD_KEY) ?? 'null') as { drawings?: unknown; folders?: unknown; from?: unknown } | null;
      if (!raw) return null;
      const drawings = sanitizeDrawings(raw.drawings);
      return drawings.length ? { drawings, folders: sanitizeFolders(raw.folders), from: typeof raw.from === 'string' ? raw.from : '' } : null;
    } catch {
      return null;
    }
  }

  /** Lists every symbol with saved drawings; picking one copies them to this chart. */
  private openImportFromSymbol(): void {
    const ls = window.localStorage;
    const prefix = `${APP.id}:drawings:`;
    const rows: Array<{ source: string; symbol: string; count: number }> = [];
    for (let i = 0; i < ls.length; i++) {
      const key = ls.key(i);
      if (!key?.startsWith(prefix)) continue;
      const [source, ...rest] = key.slice(prefix.length).split(':');
      const symbol = rest.join(':');
      if (source === this.layout.source && symbol === this.layout.symbol) continue;
      const count = this.store.loadDrawings(source, symbol).length;
      if (count > 0) rows.push({ source, symbol, count });
    }
    rows.sort((a, b) => a.source.localeCompare(b.source) || a.symbol.localeCompare(b.symbol));
    const modal = createModal('다른 종목의 드로잉 가져오기', { className: 'modal-small', onClose: () => modal.root.remove() });
    const filter = h('input', { class: 'text-input', placeholder: '종목·출처 검색 (예: WTI, twelvedata)', 'aria-label': '검색' }) as HTMLInputElement;
    const list = h('div', { class: 'ifs-list' });
    const sourceName = (id: string) => getSource(id).name;
    const label = (r: { source: string; symbol: string }) => (r.source === 'kis' ? (kisName(r.symbol) ? `${kisName(r.symbol)} ${r.symbol}` : r.symbol) : r.symbol);
    const draw = () => {
      const q = filter.value.trim().toUpperCase();
      const shown = rows.filter((r) => !q || `${label(r)} ${r.source} ${sourceName(r.source)}`.toUpperCase().includes(q));
      list.replaceChildren(
        ...(shown.length
          ? shown.map((r) =>
              h(
                'button',
                {
                  class: 'ifs-row',
                  onclick: () => {
                    const drawings = this.store.loadDrawings(r.source, r.symbol);
                    const used = new Set(drawings.map((d) => d.folder).filter(Boolean));
                    const folders = this.store.loadFolders(r.source, r.symbol).filter((f) => used.has(f.id));
                    modal.close();
                    this.pasteDrawings({ drawings, folders, from: `${sourceName(r.source)} ${label(r)}` });
                  },
                },
                h('span', { class: 'ifs-sym' }, label(r)),
                h('span', { class: 'muted small' }, sourceName(r.source)),
                h('span', { class: 'ifs-count muted small' }, `${r.count}개`),
              ),
            )
          : [h('p', { class: 'muted small' }, '드로잉이 저장된 다른 종목이 없습니다')]),
      );
    };
    filter.addEventListener('input', draw);
    modal.body.append(h('p', { class: 'muted small' }, '고른 종목의 드로잉이 지금 차트에 더해집니다. 원래 종목의 드로잉은 그대로 남습니다.'), filter, list);
    draw();
    modal.open();
    filter.focus();
  }

  private pasteDrawings(given?: { drawings: DrawingRecord[]; folders: DrawingFolder[]; from: string }): void {
    const clip = given ?? this.loadClipboard();
    if (!clip) {
      this.toast('복사한 드로잉이 없습니다');
      return;
    }
    this.saveDrawings();
    const current = this.store.loadDrawings(this.layout.source, this.layout.symbol);
    const folders = [...this.folders];
    for (const f of clip.folders) if (!folders.some((x) => x.id === f.id)) folders.push(f);
    this.store.saveFolders(this.layout.source, this.layout.symbol, folders);
    // Pasted drawings go in front of what is there.
    const base = Math.max(current.length, ...current.map((r) => r.z ?? 0));
    const next = [...current, ...clip.drawings.map((d, k) => ({ ...d, z: base + k + 1 }))];
    if (this.lastDrawingSnap !== null) this.drawingHistory.push(this.lastDrawingSnap);
    this.drawingFuture = [];
    this.lastDrawingSnap = JSON.stringify(next);
    this.store.saveDrawings(this.layout.source, this.layout.symbol, next);
    this.cancelTool();
    this.removeAllDrawingsFromChart();
    this.restoringDrawings = true;
    this.restoreDrawings(false);
    setTimeout(() => {
      this.restoringDrawings = false;
      this.objectTree.refresh();
    }, 0);
    this.toast(`${clip.from ? `${clip.from}에서 ` : ''}드로잉 ${clip.drawings.length}개를 붙여넣었습니다 (Ctrl+Z로 되돌리기)`);
  }

  /** Ctrl+Z: puts the drawings on this symbol back as they were before the last change. */
  undoDrawing(): void {
    const prev = this.drawingHistory.pop();
    if (prev === undefined) {
      this.toast('되돌릴 드로잉 작업이 없습니다');
      return;
    }
    if (this.lastDrawingSnap !== null) this.drawingFuture.push(this.lastDrawingSnap);
    this.applyDrawingSnap(prev);
  }

  /** Ctrl+Y / Ctrl+Shift+Z: does again what the last undo took back. */
  redoDrawing(): void {
    const next = this.drawingFuture.pop();
    if (next === undefined) {
      this.toast('다시 실행할 드로잉 작업이 없습니다');
      return;
    }
    if (this.lastDrawingSnap !== null) this.drawingHistory.push(this.lastDrawingSnap);
    this.applyDrawingSnap(next);
  }

  private applyDrawingSnap(prev: string): void {
    this.lastDrawingSnap = prev;
    this.store.saveDrawings(this.layout.source, this.layout.symbol, JSON.parse(prev) as DrawingRecord[]);
    this.cancelTool();
    this.removeAllDrawingsFromChart();
    this.restoringDrawings = true;
    this.restoreDrawings(false);
    setTimeout(() => {
      this.restoringDrawings = false;
      this.objectTree.refresh();
    }, 0);
  }

  /** Every symbol's drawings and folders as one JSON file the user keeps. */
  exportDrawings(): void {
    const ls = window.localStorage;
    const data: Record<string, unknown> = {};
    const prefix = `${APP.id}:`;
    for (let i = 0; i < ls.length; i++) {
      const key = ls.key(i);
      if (!key || !key.startsWith(prefix) || !/:(drawings|folders):/.test(key)) continue;
      try {
        data[key.slice(prefix.length)] = JSON.parse(ls.getItem(key) ?? 'null');
      } catch {
        /* skip unreadable entries */
      }
    }
    const payload = { format: BACKUP_FORMAT, version: 1, exportedAt: new Date().toISOString(), data };
    const blob = new Blob([JSON.stringify(payload, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
    a.download = `kandle-drawings-${stamp}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    this.toast(`드로잉 백업 파일을 저장했습니다 (${Object.keys(data).length}개 항목)`);
  }

  /** Reads a backup file and puts its drawings and folders back, replacing those of the same symbols. */
  importDrawings(): void {
    const input = h('input', { type: 'file', accept: '.json,application/json' }) as HTMLInputElement;
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      let entries: Array<[string, unknown]>;
      try {
        const payload = JSON.parse(await file.text()) as { format?: string; data?: Record<string, unknown> };
        if (payload.format !== BACKUP_FORMAT || !payload.data || typeof payload.data !== 'object') throw new Error('format');
        entries = Object.entries(payload.data).filter(([k]) => /^(drawings|folders):[^:]+:.+$/.test(k));
        if (entries.length === 0) throw new Error('empty');
      } catch {
        this.toast('드로잉 백업 파일이 아닙니다', 'error');
        return;
      }
      this.chooseImport(entries);
    };
    input.click();
  }

  /**
   * A backup can go back to the symbols it was saved from, or one of its symbols can be put on the
   * chart that is open now (for a chart that cannot be opened, or the same market on another source).
   */
  private chooseImport(entries: Array<[string, unknown]>): void {
    const groups = new Map<string, { source: string; symbol: string; drawings: DrawingRecord[]; folders: DrawingFolder[] }>();
    for (const [k, v] of entries) {
      const [kind, source, ...rest] = k.split(':');
      const symbol = rest.join(':');
      const id = `${source}:${symbol}`;
      const g = groups.get(id) ?? { source, symbol, drawings: [], folders: [] };
      if (kind === 'drawings') g.drawings = sanitizeDrawings(v);
      else g.folders = sanitizeFolders(v);
      groups.set(id, g);
    }
    const list = [...groups.values()].filter((g) => g.drawings.length > 0).sort((a, b) => a.source.localeCompare(b.source) || a.symbol.localeCompare(b.symbol));
    const restoreAll = () => {
      for (const g of groups.values()) {
        this.store.saveDrawings(g.source, g.symbol, g.drawings);
        this.store.saveFolders(g.source, g.symbol, g.folders);
      }
      this.removeAllDrawingsFromChart();
      this.restoringDrawings = true;
      this.restoreDrawings();
      setTimeout(() => {
        this.restoringDrawings = false;
        this.objectTree.refresh();
      }, 0);
      this.toast(`백업에서 ${groups.size}개 종목을 불러왔습니다`);
    };
    const here = this.meta ? displayName(this.meta) : this.layout.symbol;
    const modal = createModal('드로잉 불러오기', { className: 'modal-small', onClose: () => modal.root.remove() });
    const filter = h('input', { class: 'text-input', placeholder: '파일 속 종목 검색 (예: WTI, CL1)', 'aria-label': '검색' }) as HTMLInputElement;
    const rows = h('div', { class: 'ifs-list' });
    const draw = () => {
      const q = filter.value.trim().toUpperCase();
      const shown = list.filter((g) => !q || `${g.symbol} ${g.source} ${getSource(g.source).name}`.toUpperCase().includes(q));
      rows.replaceChildren(
        ...shown.map((g) =>
          h(
            'button',
            {
              class: 'ifs-row',
              onclick: () => {
                const used = new Set(g.drawings.map((d) => d.folder).filter(Boolean));
                modal.close();
                this.pasteDrawings({ drawings: g.drawings, folders: g.folders.filter((f) => used.has(f.id)), from: `${getSource(g.source).name} ${g.symbol}` });
              },
            },
            h('span', { class: 'ifs-sym' }, g.symbol),
            h('span', { class: 'muted small' }, getSource(g.source).name),
            h('span', { class: 'ifs-count muted small' }, `${g.drawings.length}개`),
          ),
        ),
      );
    };
    filter.addEventListener('input', draw);
    modal.body.append(
      h('button', {
        class: 'btn',
        onclick: () => {
          if (!window.confirm(`백업의 ${groups.size}개 종목을 원래 종목으로 불러옵니다. 같은 종목의 현재 드로잉은 백업 내용으로 바뀝니다. 계속할까요?`)) return;
          modal.close();
          restoreAll();
        },
      }, `종목별로 모두 불러오기 (${groups.size}개 종목)`),
      h('p', { class: 'muted small', style: 'margin:14px 0 6px' }, `또는 파일 속 한 종목을 골라 지금 차트(${here})에 더하기:`),
      filter,
      rows,
    );
    draw();
    modal.open();
  }

  private folderHidden(folder: string | undefined): boolean {
    return !!folder && this.folders.some((f) => f.id === folder && f.hidden);
  }

  /** Shows or hides each drawing from its own eye toggle and its folder's. */
  private applyDrawingVisibility(): void {
    for (const o of this.chart.getOverlays({ groupId: DRAWINGS_GROUP })) {
      const visible = this.drawingVisible((o.extendData ?? {}) as DrawingExt);
      if (o.visible !== visible) this.chart.overrideOverlay({ id: o.id, visible });
    }
  }

  /** Own eye toggle, folder, hide-all and the timeframes it is set to show on. */
  private drawingVisible(ext: { hidden?: boolean; folder?: string; hideOn?: string[] }): boolean {
    if (ext.hidden || this.allHidden || this.folderHidden(ext.folder)) return false;
    const kind = getTimeframe(this.layout.timeframe)?.period.type;
    return !(kind && ext.hideOn?.includes(kind));
  }

  private setAllLocked(locked: boolean): void {
    this.allLocked = locked;
    try {
      window.localStorage.setItem('kandle.drawings.locked', locked ? '1' : '0');
    } catch {
      /* storage unavailable */
    }
    for (const o of this.chart.getOverlays({ groupId: DRAWINGS_GROUP })) {
      this.chart.overrideOverlay({ id: o.id, lock: locked || !!(o.extendData as DrawingExt | undefined)?.locked });
    }
    this.toast(locked ? '모든 드로잉을 잠갔습니다' : '드로잉 잠금을 풀었습니다');
    this.updateDrawbar();
  }

  /**
   * Replaces a drawing's extendData. The chart engine merges overrides into the old object
   * (removed keys stay, arrays keep their tail), so clear it first, then set the new one.
   */
  private setExtendData(id: string, ext: DrawingExt): void {
    this.chart.overrideOverlay({ id, extendData: null });
    this.chart.overrideOverlay({ id, extendData: ext });
  }

  private patchDrawing(id: string, patch: Partial<DrawingExt>): void {
    const o = this.chart.getOverlays({ id })[0];
    if (!o) return;
    const ext: DrawingExt = { ...((o.extendData ?? {}) as DrawingExt), ...patch };
    for (const k of Object.keys(ext) as Array<keyof DrawingExt>) if (ext[k] === undefined) delete ext[k];
    this.setExtendData(id, ext);
    this.applyDrawingVisibility();
    this.saveDrawings();
  }

  private removeAllDrawingsFromChart(): void {
    this.restoringDrawings = true;
    this.chart.removeOverlay({ groupId: DRAWINGS_GROUP });
    this.selectedDrawing = null;
    // onRemoved schedules saves; keep them suppressed until they have run.
    setTimeout(() => {
      this.restoringDrawings = false;
    }, 0);
  }

  private restoreDrawings(resetHistory = true): void {
    this.folders = this.store.loadFolders(this.layout.source, this.layout.symbol);
    const records = this.store.loadDrawings(this.layout.source, this.layout.symbol);
    if (resetHistory) {
      this.drawingHistory = [];
      this.drawingFuture = [];
      this.lastDrawingSnap = JSON.stringify(records);
    }
    if (records.length === 0) {
      this.objectTree.refresh();
      return;
    }
    const handlers = this.overlayHandlers();
    const created = this.chart.createOverlay(
      records.map((r, i) => ({
        name: r.name,
        groupId: DRAWINGS_GROUP,
        zLevel: r.z ?? i + 1,
        points: r.points,
        extendData:
          r.text || r.hidden || r.folder || r.levels || r.style || r.hideOn || r.locked || r.fibLog
            ? { text: r.text, hidden: r.hidden, folder: r.folder, levels: r.levels, style: r.style, hideOn: r.hideOn, locked: r.locked, fibLog: r.fibLog }
            : undefined,
        visible: this.drawingVisible(r),
        lock: this.allLocked || !!r.locked,
        mode: this.magnetMode,
        ...handlers,
      })),
    );
    if (Array.isArray(created)) created.forEach((id) => this.noteCreated(id));
    this.objectTree.refresh();
  }

  // ---------------------------------------------------------------- theme, price, status

  toggleTheme(): void {
    this.applyTheme(this.layout.theme === 'dark' ? 'light' : 'dark', true);
  }

  private themeKey(): string {
    return window.matchMedia('(max-width: 640px)').matches ? 'scandle.theme.phone' : 'scandle.theme.desktop';
  }

  private applyTheme(theme: Theme, persist: boolean): void {
    document.documentElement.dataset.theme = theme;
    this.el.themeBtn.innerHTML = theme === 'dark' ? ICONS.sun : ICONS.moon;
    if (this.chart) {
      this.chart.setStyles(theme);
      this.chart.setStyles(chartStyles(theme));
      this.applyCanvas();
      applyChartType(this.chart, this.chartStyle().type);
    }
    if (persist) {
      localStorage.setItem(this.themeKey(), theme);
      this.layout = { ...this.layout, theme };
      this.persistLayout();
    }
  }

  /**
   * The user's canvas settings (background, grid, crosshair, axes, candle colours). Saved settings
   * apply in both themes (a dark canvas can stay dark with a light page); unsaved defaults are the
   * dark theme's.
   */
  /** Light or dark by the canvas colour the user sees (a saved dark canvas in light mode is dark). */
  private canvasTheme(): Theme {
    const bg = this.el.chart.style.background;
    const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(bg) ?? null;
    const hex = /^#([0-9a-f]{6})$/i.exec(bg);
    const [r, g, b] = m ? [Number(m[1]), Number(m[2]), Number(m[3])] : hex ? [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)) : [NaN, NaN, NaN];
    if (!Number.isFinite(r)) return this.layout.theme ?? 'dark';
    return 0.299 * r + 0.587 * g + 0.114 * b < 128 ? 'dark' : 'light';
  }

  /** Styles for the split screen's other charts: the theme's, then the main chart's canvas. */
  private paneStyles(theme: Theme): DeepPartial<Styles> {
    const base = chartStyles(theme) as Record<string, unknown>;
    const dark = theme === 'dark' || hasSavedCanvas();
    return (dark ? deepMerge(base, canvasStyles(this.canvas) as Record<string, unknown>) : base) as DeepPartial<Styles>;
  }

  private applyCanvas(): void {
    const dark = (this.layout.theme ?? 'dark') === 'dark' || hasSavedCanvas();
    this.el.chart.style.background = dark ? this.canvas.background : '';
    if (!this.chart) return;
    if (dark) this.chart.setStyles(canvasStyles(this.canvas));
    window.dispatchEvent(new CustomEvent('scandle:canvas'));
    const position = this.canvas.scaleLeft ? 'left' : 'right';
    const panes = new Set<string>(['candle_pane', ...this.chart.getIndicators().map((i) => i.paneId)]);
    for (const paneId of panes) this.chart.overrideYAxis({ paneId, position });
    // Recreating the axis turns auto-fit back on; fit once and lock again.
    this.lockPriceSoon();
  }

  async openChartSettings(): Promise<void> {
    this.closeScaleMenu();
    const result = await openChartSettings(this.canvas, this.chartStyle().scale);
    if (!result) return;
    this.canvas = result.canvas;
    saveCanvas(this.canvas);
    this.chart.setStyles(chartStyles(this.layout.theme));
    this.applyCanvas();
    applyChartType(this.chart, this.chartStyle().type);
    if (result.scale !== this.chartStyle().scale) this.setChartStyle({ scale: result.scale });
  }

  private closeScaleMenu(): void {
    this.scaleMenu?.remove();
    this.scaleMenu = null;
  }

  /** Gear in the chart's bottom-right corner: scale mode, scale side and the settings dialog. */
  /**
   * TradingView's "A": lit while the price axis follows the bars by itself. It should be dark
   * except for a moment after a symbol loads; pressing it while lit stops that, pressing it while
   * dark fits the axis once.
   */
  private renderAutoButton(): HTMLElement {
    const btn = h('button', {
      class: 'scale-gear auto-btn',
      title: '가격 자동 맞춤 (켜져 있으면 눌러서 끄기, 꺼져 있으면 눌러서 한 번 맞추기)',
      'aria-label': '가격 자동 맞춤',
      onclick: () => {
        if (this.candleYAxes().some((a) => a.getAutoCalcTickFlag())) this.lockPrice();
        else {
          this.autoFitPrice();
          this.lockPriceSoon();
        }
      },
    }, 'A');
    window.setInterval(() => {
      if (!this.chart) return;
      const on = this.candleYAxes().some((a) => a.getAutoCalcTickFlag());
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', String(on));
    }, 300);
    return btn;
  }

  private renderNowButton(): HTMLElement {
    return h('button', {
      class: 'scale-gear now-btn',
      title: '현재가로 돌아가기 (Alt+R)',
      'aria-label': '현재가로 돌아가기',
      html: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h12M13 7l5 5-5 5"/><path d="M20 5v14"/></svg>',
      onclick: () => this.goToNow(),
    });
  }

  private renderScaleGear(): HTMLElement {
    const gear = h('button', {
      class: 'scale-gear',
      title: '스케일·차트 설정',
      'aria-label': '스케일·차트 설정',
      html: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M10.33 4.32c.43-1.76 2.92-1.76 3.35 0a1.72 1.72 0 0 0 2.57 1.07c1.54-.94 3.31.83 2.37 2.37a1.72 1.72 0 0 0 1.06 2.57c1.76.43 1.76 2.92 0 3.35a1.72 1.72 0 0 0-1.07 2.57c.94 1.54-.83 3.31-2.37 2.37a1.72 1.72 0 0 0-2.57 1.06c-.43 1.76-2.92 1.76-3.35 0a1.72 1.72 0 0 0-2.57-1.07c-1.54.94-3.31-.83-2.37-2.37a1.72 1.72 0 0 0-1.06-2.57c-1.76-.43-1.76-2.92 0-3.35a1.72 1.72 0 0 0 1.07-2.57c-.94-1.54.83-3.31 2.37-2.37 1 .61 2.3.07 2.57-1.06z"/><circle cx="12" cy="12" r="3"/></svg>',
      onclick: (e: Event) => {
        e.stopPropagation();
        if (this.scaleMenu) {
          this.closeScaleMenu();
          return;
        }
        this.openScaleMenu();
      },
    });
    return gear;
  }

  /**
   * The gear's list (scale, scale side, chart settings). From the gear it opens in the corner;
   * from a right-click on the chart (`at`) it opens at the pointer, as TradingView's chart menu.
   */
  private openScaleMenu(at?: { x: number; y: number }): void {
    this.closeScaleMenu();
    {
        const cur = this.chartStyle().scale;
        const item = (label: string, on: boolean, key: string, act: () => void) =>
          h('button', { class: `sm-item${on ? ' on' : ''}`, onclick: () => (this.closeScaleMenu(), act()) }, h('span', { class: 'sm-check' }, on ? '✓' : ''), h('span', { class: 'sm-label' }, label), h('span', { class: 'sm-key' }, key));
        const menu = h(
          'div',
          { class: 'scale-menu', role: 'menu' },
          item('가격 스케일 초기화', false, 'Alt+R', () => this.resetPriceScale()),
          item(backfillFor(this.layout.source, this.layout.symbol) ? '과거 데이터 붙이기 (CSV) ✓' : '과거 데이터 붙이기 (CSV)…', false, '', () => this.openBackfill()),
          h('div', { class: 'sm-sep' }),
          item('레귤러', cur === 'normal', '', () => this.setChartStyle({ scale: 'normal' })),
          item('퍼센트', cur === 'percent', '', () => this.setChartStyle({ scale: 'percent' })),
          item('로그', cur === 'log', '', () => this.setChartStyle({ scale: 'log' })),
          h('div', { class: 'sm-sep' }),
          item(this.canvas.scaleLeft ? '스케일 오른쪽으로 옮기기' : '스케일 왼쪽으로 옮기기', false, '', () => {
            this.canvas = { ...this.canvas, scaleLeft: !this.canvas.scaleLeft };
            saveCanvas(this.canvas);
            this.applyCanvas();
          }),
          h('div', { class: 'sm-sep' }),
          item('차트 설정…', false, '', () => void this.openChartSettings()),
        );
        menu.addEventListener('pointerdown', (ev) => ev.stopPropagation());
        if (at) {
          menu.classList.add('at-pointer');
          document.body.append(menu);
          const r = menu.getBoundingClientRect();
          menu.style.left = `${Math.min(at.x, window.innerWidth - r.width - 8)}px`;
          menu.style.top = `${Math.min(at.y, window.innerHeight - r.height - 8)}px`;
        } else this.el.chart.parentElement?.append(menu);
        this.scaleMenu = menu;
        setTimeout(() => document.addEventListener('pointerdown', () => this.closeScaleMenu(), { once: true }), 0);
        const esc = (ev: KeyboardEvent) => {
          if (ev.key !== 'Escape') return;
          this.closeScaleMenu();
          document.removeEventListener('keydown', esc, true);
        };
        document.addEventListener('keydown', esc, true);
    }
  }

  /** The candle pane's price axes (more than one when a compared symbol has its own). */
  private candleYAxes(): Array<{ getAutoCalcTickFlag(): boolean; setAutoCalcTickFlag(v: boolean): void; getRange(): { from: number; to: number } }> {
    const pane = (this.chart as unknown as { getDrawPaneById?: (id: string) => { getYAxisComponents?: () => unknown[] } | null }).getDrawPaneById?.(CANDLE_PANE);
    return (pane?.getYAxisComponents?.() ?? []) as ReturnType<App['candleYAxes']>;
  }

  /** Price axis follows the visible bars again. */
  private autoFitPrice(): void {
    const axes = this.candleYAxes().filter((a) => !a.getAutoCalcTickFlag());
    if (axes.length === 0) return;
    for (const a of axes) a.setAutoCalcTickFlag(true);
    (this.chart as unknown as { layout?: (o: object) => void }).layout?.({ measureWidth: true, update: true, buildYAxisTick: true });
  }

  /**
   * TradingView-style panning: dragging empty chart space moves it up and down as well as
   * sideways. The engine only pans vertically once the price axis is in manual mode, so a press
   * on the price area switches it to manual; if the press did not move the chart (a click, or a
   * drawing was dragged), auto-fit comes back. Auto-fit also returns on a new symbol or
   * timeframe and from the scale menu's reset.
   */
  /**
   * The price axis never re-fits on its own (TradingView with auto-scale off): it is fitted once
   * when a symbol or timeframe loads and by Alt+R / the 현재가로 button, and otherwise moves only
   * when the user drags or zooms it. Any press or wheel on the chart locks it first, so a drag
   * pans freely up and down as well as sideways.
   */
  private installFreePan(): void {
    const el = this.el.chart;
    // Right-click on the chart: the gear's list at the pointer (a drawing's own menu comes first).
    el.addEventListener('contextmenu', (e) => {
      if (this.pendingDrawing || (e.target as HTMLElement).closest('.sel-bar, .scale-menu, input, textarea')) return;
      e.preventDefault();
      this.openScaleMenu({ x: e.clientX, y: e.clientY });
    });
    // Modifier keys for drawing drags (Ctrl: copy, Shift: one axis, Alt: no channel snapping).
    const keys = (e: KeyboardEvent | MouseEvent) => {
      dragKeys.shift = e.shiftKey;
      dragKeys.ctrl = e.ctrlKey || e.metaKey;
      dragKeys.alt = e.altKey;
    };
    for (const ev of ['keydown', 'keyup', 'pointerdown', 'pointermove'] as const) window.addEventListener(ev, keys as EventListener, true);
    window.addEventListener('blur', () => Object.assign(dragKeys, { shift: false, ctrl: false, alt: false }));
    el.addEventListener(
      'pointerdown',
      (e) => {
        // What was selected before this press (Ctrl+click adds the new drawing to it).
        this.lastSelectedDrawing = this.selectedDrawing;
        this.lockPrice();
        if (e.button === 0) this.startLogPan(e);
      },
      true,
    );
    el.addEventListener('wheel', () => this.lockPrice(), { capture: true, passive: true });
    this.installAxisGestures();
  }

  /**
   * TradingView's scaling: each axis scales only itself.
   * - Mouse wheel over the price axis scales prices; over the time axis, time.
   * - Two fingers: on the price axis they scale prices, on the time axis time. On the chart, fingers
   *   spread up and down scale prices, spread sideways scale time.
   */
  private installAxisGestures(): void {
    const el = this.el.chart;
    const rectOf = (paneId: string, part: 'main' | 'yAxis') => this.chart.getDom(paneId, part)?.getBoundingClientRect() ?? null;
    const inside = (r: DOMRect | null, x: number, y: number) => !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    const zone = (x: number, y: number): 'price' | 'time' | 'body' | null => {
      if (inside(rectOf(CANDLE_PANE, 'yAxis'), x, y)) return 'price';
      if (inside(rectOf('x_axis_pane', 'main'), x, y)) return 'time';
      if (inside(rectOf(CANDLE_PANE, 'main'), x, y)) return 'body';
      return null;
    };
    el.addEventListener(
      'wheel',
      (e) => {
        const z = zone(e.clientX, e.clientY);
        // Ctrl+wheel on the chart scales prices around the pointer (instead of the browser's page zoom).
        if (z === 'body' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          e.stopPropagation();
          const start = this.priceRange();
          const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
          if (start) this.setPriceRange(start, Math.exp(Math.max(-300, Math.min(300, dy)) * 0.00077), e.clientY);
          return;
        }
        if (z === 'price') {
          e.preventDefault();
          e.stopPropagation();
          const start = this.priceRange();
          if (start) this.setPriceRange(start, e.deltaY > 0 ? 1.08 : 1 / 1.08, e.clientY);
        } else if (z === 'time') {
          e.preventDefault();
          e.stopPropagation();
          const r = rectOf(CANDLE_PANE, 'main');
          this.chart.zoomAtCoordinate(e.deltaY > 0 ? 0.9 : 1.1, { x: e.clientX - (r?.left ?? 0), y: 0 });
        }
      },
      { capture: true, passive: false },
    );

    // Mouse drag on the price axis. The engine's own scaling divides the pointer's page y by where
    // the drag started, so it jumps near the top of the page; this scales by the distance dragged.
    el.addEventListener(
      'mousedown',
      (e) => {
        if (e.button !== 0 || zone(e.clientX, e.clientY) !== 'price') return;
        const start = this.priceRange();
        if (!start) return;
        e.preventDefault();
        e.stopPropagation();
        this.lockPrice();
        const y0 = e.clientY;
        const move = (ev: MouseEvent) => {
          const box = rectOf(CANDLE_PANE, 'main');
          // Down: more prices on screen (squeezed); up: fewer (stretched).
          this.setPriceRange(start, Math.exp((ev.clientY - y0) / priceDragPx()), box ? box.top + box.height / 2 : y0);
        };
        const up = () => {
          window.removeEventListener('mousemove', move, true);
          window.removeEventListener('mouseup', up, true);
        };
        window.addEventListener('mousemove', move, true);
        window.addEventListener('mouseup', up, true);
      },
      { capture: true },
    );

    // Touch, as in TradingView's app: two fingers on the chart zoom time only; one finger dragged
    // on the price axis scales prices, on the time axis scales time. One finger on the chart pans.
    let pinch: { mode: 'price' | 'time'; dist0: number; last: number; start: Record<string, number>; anchorY: number; anchorX: number; factor: number } | null = null;
    let axisDrag: { mode: 'price' | 'time'; x0: number; y0: number; lastX: number; start: Record<string, number>; anchorY: number; factor: number } | null = null;
    el.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length !== 1) {
          axisDrag = null;
          return;
        }
        const t = e.touches[0];
        const z = zone(t.clientX, t.clientY);
        if (z !== 'price' && z !== 'time') return;
        const start = this.priceRange();
        if (z === 'price' && !start) return;
        if (z === 'price') this.lockPrice();
        axisDrag = { mode: z, x0: t.clientX, y0: t.clientY, lastX: t.clientX, start: start ?? {}, anchorY: t.clientY, factor: 1 };
        e.preventDefault();
        e.stopPropagation();
      },
      { capture: true, passive: false },
    );
    el.addEventListener(
      'touchmove',
      (e) => {
        if (!axisDrag || e.touches.length !== 1) return;
        e.preventDefault();
        e.stopPropagation();
        const t = e.touches[0];
        if (axisDrag.mode === 'price') {
          // Down: more prices on screen (squeezed); up: fewer (stretched).
          axisDrag.factor = Math.exp((t.clientY - axisDrag.y0) / priceDragPx());
          const box = rectOf(CANDLE_PANE, 'main');
          this.setPriceRange(axisDrag.start, axisDrag.factor, box ? box.top + box.height / 2 : axisDrag.anchorY);
        } else {
          // Right: wider bars (fewer on screen); left: narrower. Anchored at the right edge.
          const r = rectOf(CANDLE_PANE, 'main');
          const dx = t.clientX - axisDrag.lastX;
          axisDrag.lastX = t.clientX;
          if (dx) this.chart.zoomAtCoordinate(Math.exp(dx / 120), { x: (r?.width ?? 0) - 1, y: 0 });
        }
      },
      { capture: true, passive: false },
    );
    const endAxis = () => {
      if (!axisDrag) return;
      const done = axisDrag;
      axisDrag = null;
      if (done.mode === 'price') {
        const box = rectOf(CANDLE_PANE, 'main');
        setTimeout(() => this.setPriceRange(done.start, done.factor, box ? box.top + box.height / 2 : done.anchorY), 0);
      }
    };
    el.addEventListener('touchend', endAxis, { capture: true });
    el.addEventListener('touchcancel', endAxis, { capture: true });
    const span = (t: TouchList, mode: 'price' | 'time') =>
      Math.max(8, mode === 'price' ? Math.abs(t[0].clientY - t[1].clientY) : Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY));
    el.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length !== 2) return;
        const [a, b] = [e.touches[0], e.touches[1]];
        const mx = (a.clientX + b.clientX) / 2;
        const my = (a.clientY + b.clientY) / 2;
        const z = zone(mx, my);
        if (!z) return;
        const mode = z === 'body' ? 'time' : z;
        const start = this.priceRange();
        if (mode === 'price' && !start) return;
        if (mode === 'price') this.lockPrice();
        pinch = { mode, dist0: span(e.touches, mode), last: span(e.touches, mode), start: start ?? {}, anchorY: my, anchorX: mx, factor: 1 };
        e.preventDefault();
        e.stopPropagation();
      },
      { capture: true, passive: false },
    );
    el.addEventListener(
      'touchmove',
      (e) => {
        if (!pinch || e.touches.length !== 2) return;
        e.preventDefault();
        e.stopPropagation();
        const d = span(e.touches, pinch.mode);
        if (pinch.mode === 'price') {
          // Fingers apart: zoom in (a smaller price range).
          pinch.factor = pinch.dist0 / d;
          this.setPriceRange(pinch.start, pinch.factor, pinch.anchorY);
        } else {
          const r = rectOf(CANDLE_PANE, 'main');
          this.chart.zoomAtCoordinate(d / pinch.last, { x: pinch.anchorX - (r?.left ?? 0), y: 0 });
          pinch.last = d;
        }
      },
      { capture: true, passive: false },
    );
    const end = (e: TouchEvent) => {
      if (!pinch || e.touches.length >= 2) return;
      // The engine saw the first finger go down and ends its own drag on this touchend, putting the
      // price range back; set the pinched range again once it has.
      const done = pinch;
      pinch = null;
      if (done.mode === 'price') setTimeout(() => this.setPriceRange(done.start, done.factor, done.anchorY), 0);
    };
    el.addEventListener('touchend', end, { capture: true });
    el.addEventListener('touchcancel', end, { capture: true });
  }

  /** The price axis range, with its log-space ends (equal to the prices on a linear axis). */
  private priceRange(): Record<string, number> | null {
    const axis = this.candleYAxes()[0] as unknown as { getRange(): Record<string, number> } | undefined;
    return axis ? { ...axis.getRange() } : null;
  }

  /** Scales the price axis from `start` by `factor` (>1 shows more prices) around the price at screen y. */
  private setPriceRange(start: Record<string, number>, factor: number, clientY: number): void {
    const axis = this.candleYAxes()[0] as unknown as { name?: string; reverse?: boolean; setRange(r: object): void } | undefined;
    const box = this.chart.getDom(CANDLE_PANE, 'main')?.getBoundingClientRect();
    if (!axis || !box || !Number.isFinite(factor) || factor <= 0) return;
    this.lockPrice();
    const log = axis.name === 'logarithm';
    const lo = start.realFrom;
    const hi = start.realTo;
    let t = (clientY - box.top) / box.height;
    t = Math.min(1, Math.max(0, t));
    const anchor = axis.reverse ? lo + t * (hi - lo) : hi - t * (hi - lo);
    const realFrom = anchor - (anchor - lo) * factor;
    const realTo = anchor + (hi - anchor) * factor;
    if (!(realTo > realFrom)) return;
    const from = log ? 10 ** realFrom : realFrom;
    const to = log ? 10 ** realTo : realTo;
    // The engine's own setRange: during a drag startLogPan puts a stand-in on the axis that turns
    // every range into a pan.
    const set = (Object.getPrototypeOf(axis) as { setRange(r: object): void }).setRange;
    set.call(axis, { ...start, from, to, range: to - from, realFrom, realTo, realRange: realTo - realFrom, displayFrom: from, displayTo: to, displayRange: to - from });
    this.chart.resize();
  }

  /**
   * The engine pans a log price axis in prices rather than in log space, so dragging down squeezes
   * the chart toward zero (a 10,000-400,000 range becomes 0-300,000). While the chart itself is
   * being dragged on a log axis, the range is set again here from the drag distance in log space:
   * the chart moves up and down without changing its scale.
   */
  private startLogPan(e: PointerEvent): void {
    const axis = this.candleYAxes()[0] as
      | (ReturnType<App['candleYAxes']>[number] & { name?: string; reverse?: boolean; setRange(r: object): void; getRange(): Record<string, number> })
      | undefined;
    const main = this.chart.getSize(CANDLE_PANE, 'main');
    if (!axis || axis.name !== 'logarithm' || !main?.height) return;
    // Only a drag on the chart body pans; on the price axis the engine rescales, and that stays as is.
    const body = this.chart.getDom(CANDLE_PANE, 'main')?.getBoundingClientRect();
    if (body && (e.clientX < body.left || e.clientX > body.right || e.clientY < body.top || e.clientY > body.bottom)) return;
    const start = { ...axis.getRange() } as Record<string, number>;
    const y0 = e.clientY;
    let y = y0;
    const track = (ev: PointerEvent) => {
      y = ev.clientY;
    };
    // The engine calls setRange on this axis only while it pans the chart; hand it the range for
    // the same drag measured in log space instead of in prices.
    const own = Object.prototype.hasOwnProperty.call(axis, 'setRange');
    const original = axis.setRange;
    axis.setRange = (range: object) => {
      const shift = ((y - y0) / main.height) * (start.realTo - start.realFrom) * (axis.reverse ? -1 : 1);
      const realFrom = start.realFrom + shift;
      const realTo = start.realTo + shift;
      const from = 10 ** realFrom;
      const to = 10 ** realTo;
      const fixed = Number.isFinite(from) && Number.isFinite(to)
        ? { ...range, from, to, range: to - from, realFrom, realTo, realRange: realTo - realFrom, displayFrom: from, displayTo: to, displayRange: to - from }
        : range;
      original.call(axis, fixed);
    };
    const up = () => {
      window.removeEventListener('pointermove', track, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
      if (own) axis.setRange = original;
      else delete (axis as { setRange?: unknown }).setRange;
    };
    window.addEventListener('pointermove', track, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
  }

  private lockPrice(): void {
    for (const a of this.candleYAxes()) if (a.getAutoCalcTickFlag()) a.setAutoCalcTickFlag(false);
  }

  private lockTimer = 0;
  /** Lets the engine fit the price axis to the bars once more, then locks it again. */
  private lockPriceSoon(delay = 120): void {
    clearTimeout(this.lockTimer);
    this.lockTimer = window.setTimeout(() => this.lockPrice(), delay);
  }

  /**
   * Joins an imported CSV dataset in front of this chart's own history, for symbols whose live
   * data starts late (Bybit silver from 2026, while the CSV goes back decades).
   */
  private openBackfill(): void {
    const datasets = csvStore().list();
    const current = backfillFor(this.layout.source, this.layout.symbol);
    const here = this.meta ? displayName(this.meta) : this.layout.symbol;
    const modal = createModal('과거 데이터 붙이기', { className: 'modal-small', onClose: () => modal.root.remove() });
    const day = (t: number) => new Date(t).toISOString().slice(0, 10);
    const apply = (symbol: string | null) => {
      setBackfill(this.layout.source, this.layout.symbol, symbol);
      modal.close();
      (this.chart as unknown as { resetData?: () => void }).resetData?.();
      this.toast(symbol ? `${here} 앞에 ${csvStore().get(symbol)?.name ?? symbol} 데이터를 붙였습니다` : '붙인 과거 데이터를 뗐습니다');
    };
    const list = h(
      'div',
      { class: 'ifs-list' },
      ...(datasets.length
        ? datasets.map((d) =>
            h(
              'button',
              { class: `ifs-row${d.symbol === current ? ' on' : ''}`, onclick: () => apply(d.symbol) },
              h('span', { class: 'ifs-sym' }, `${d.symbol === current ? '✓ ' : ''}${d.name}`),
              h('span', { class: 'muted small' }, `${day(d.first)} ~ ${day(d.last)}`),
              h('span', { class: 'ifs-count muted small' }, getTimeframe(d.timeframe)?.label ?? d.timeframe),
            ),
          )
        : [h('p', { class: 'muted small' }, '불러온 CSV가 없습니다. 종목 검색창의 Import CSV로 먼저 불러와 주세요.')]),
    );
    modal.body.append(
      h('p', { class: 'muted small' }, `${here} 차트가 가진 데이터보다 오래된 구간을 고른 CSV로 채웁니다. 최근 구간과 실시간 갱신은 지금 출처 그대로입니다.`),
      list,
      ...(current ? [h('button', { class: 'btn btn-ghost', style: 'margin-top:10px', onclick: () => apply(null) }, '붙인 데이터 떼기')] : []),
    );
    modal.open();
  }

  /** Back to the latest bar with the price axis fitted to it once (Alt+R). */
  goToNow(): void {
    this.autoFitPrice();
    this.chart.scrollToRealTime(200);
    this.lockPriceSoon(450);
  }

  /** Fits the price axis to the visible bars again (undoes a manual drag of the scale). */
  private resetPriceScale(): void {
    this.autoFitPrice();
    applyPriceScale(this.chart, this.chartStyle().scale);
    this.chart.scrollToRealTime(200);
    this.lockPriceSoon(450);
  }

  // ---------------------------------------------------------------- chart type and scale

  chartStyle(): ChartStyle {
    return { type: this.layout.chartType ?? 'candles', scale: this.layout.scale ?? 'log' };
  }

  /** Changes how bars are drawn and the price scale. Indicators, scripts and alerts keep reading the real bars. */
  setChartStyle(change: Partial<ChartStyle>): ChartStyle {
    const current = this.chartStyle();
    const next = { ...current, ...change };
    if (next.type !== current.type) applyChartType(this.chart, next.type);
    const reload = next.type !== current.type && (isBrickType(next.type) || isBrickType(current.type));
    if (next.scale !== current.scale) {
      applyPriceScale(this.chart, next.scale);
      this.lockPriceSoon();
    }
    this.layout = { ...this.layout, chartType: next.type, scale: next.scale };
    // A scale the user or an agent picks stays, even when the last compared symbol goes.
    if (change.scale !== undefined) delete this.layout.compareScale;
    this.persistLayout();
    this.styleControl.refresh();
    // 렌코 and the like are other bars: load them (or the real bars again).
    if (reload) this.chart.resetData();
    return next;
  }

  private refreshPriceFromChart(): void {
    const list = this.chart.getDataList();
    const last = list[list.length - 1];
    if (last) this.updatePrice({ time: last.timestamp, open: last.open, high: last.high, low: last.low, close: last.close, volume: last.volume ?? 0 });
  }

  private updatePrice(candle: Candle): void {
    this.paintPhoneHead();
    const precision = this.meta?.pricePrecision ?? 2;
    const prev = this.lastPrice;
    this.lastPrice = candle.close;
    const change = candle.open ? ((candle.close - candle.open) / candle.open) * 100 : 0;
    this.el.price.replaceChildren(
      h('span', { class: `price-last ${prev === null ? '' : candle.close >= prev ? 'tick-up' : 'tick-down'}` }, candle.close.toFixed(precision)),
      h('span', { class: `price-change ${change >= 0 ? 'up' : 'down'}`, title: '현재 봉 시가 대비 변동' }, `${change >= 0 ? '+' : ''}${change.toFixed(2)}%`),
    );
  }

  private setStreamStatus(status: StreamStatus): void {
    const labels: Record<StreamStatus, string> = { connecting: '연결 중', live: '실시간', reconnecting: '다시 연결 중', closed: '오프라인', polling: '주기 갱신', delayed: '지연', static: '고정 데이터' };
    this.el.status.className = `status status-${status}`;
    this.el.status.replaceChildren(h('span', { class: 'dot' }), h('span', { class: 'status-label' }, labels[status]));
  }

  /** TradingView's 차트 스냅샷 menu: download or copy the whole chart (price pane and indicator panes). */
  private openSnapshotMenu(anchor: HTMLElement): void {
    const old = document.querySelector('.snapshot-menu');
    old?.remove();
    if (old) return;
    const item = (label: string, keys: string, icon: string, run: () => void) =>
      h('button', { class: 'snap-item', onclick: () => { menu.remove(); run(); } },
        h('span', { class: 'snap-icon', html: icon }), h('span', { class: 'snap-label' }, label), h('span', { class: 'snap-keys muted' }, keys));
    const menu = h('div', { class: 'snapshot-menu', role: 'menu' },
      h('div', { class: 'snap-title muted' }, '차트 스냅샷'),
      item('이미지 다운로드', 'Ctrl + Alt + S', '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5M4 19h16"/></svg>', () => void this.saveImage()),
      item('이미지 복사', 'Ctrl + Shift + S', '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="1.5"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/></svg>', () => void this.copyImage()),
    );
    // From the topbar's ⋯ menu the button closes with it; then the menu opens under the topbar's right end.
    const r = anchor.getBoundingClientRect();
    const shown = r.width > 0 && anchor.closest('.tb-menu, .topbar-more') === null;
    menu.style.top = `${shown ? r.bottom + 6 : 52}px`;
    menu.style.right = `${shown ? Math.max(8, window.innerWidth - r.right) : 12}px`;
    document.body.append(menu);
    const close = (e: Event) => {
      if (!menu.contains(e.target as Node) && !anchor.contains(e.target as Node)) {
        menu.remove();
        document.removeEventListener('pointerdown', close, true);
      }
    };
    document.addEventListener('pointerdown', close, true);
  }

  /**
   * The whole chart as a picture, without the legend's hide/settings/source/delete buttons: they are
   * taken off for one frame while the picture is made.
   */
  private async chartPicture(): Promise<string> {
    // The canvas colour the user sees (a saved dark canvas stays dark in light mode), else the page's.
    const bg = this.el.chart.style.background || getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#0f1115';
    const styles = this.chart.getStyles() as unknown as { indicator: { tooltip: { features: unknown[] } } };
    // A copy: the engine merges new styles into the same objects.
    const features = JSON.parse(JSON.stringify(styles.indicator.tooltip.features)) as unknown[];
    // An empty list is merged away by the engine, so the buttons are made invisible instead.
    const clear = (features as Array<Record<string, unknown>>).map((f) => ({ ...f, color: 'rgba(0,0,0,0)', activeColor: 'rgba(0,0,0,0)', backgroundColor: 'rgba(0,0,0,0)', activeBackgroundColor: 'rgba(0,0,0,0)' }));
    this.chart.setStyles({ indicator: { tooltip: { features: clear } } } as never);
    // The engine redraws on a later frame; wait for it so the picture shows the change.
    this.chart.resize();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
    try {
      return this.chart.getConvertPictureUrl(true, 'png', bg);
    } finally {
      this.chart.setStyles({ indicator: { tooltip: { features } } } as never);
      this.chart.resize();
    }
  }

  private async copyImage(): Promise<void> {
    try {
      const blob = await (await fetch(await this.chartPicture())).blob();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      this.toast('차트 이미지를 복사했습니다');
    } catch {
      this.toast('이미지를 복사하지 못했습니다. 브라우저가 클립보드 권한을 막았을 수 있습니다.', 'error');
    }
  }

  private async saveImage(): Promise<void> {
    const url = await this.chartPicture();
    const a = h('a', { href: url, download: `${APP.id}-${this.layout.symbol}-${this.layout.timeframe}.png` });
    document.body.append(a);
    a.click();
    a.remove();
  }

  toast(message: string, kind: 'info' | 'error' = 'info'): void {
    const t = h('div', { class: `toast toast-${kind}`, role: kind === 'error' ? 'alert' : 'status' }, message);
    this.el.toasts.append(t);
    setTimeout(() => t.remove(), kind === 'error' ? 6000 : 3000);
  }

  /** Shows the banner for a newer build (src/update.ts) above the toasts. */
  offerUpdate(): void {
    if (this.el.toasts.querySelector('.update-banner')) return;
    this.el.toasts.prepend(createUpdateBanner({ beforeReload: () => this.prepareReload() }));
  }

  /**
   * Before a reload into a new build: saves the drawings and the script draft now (they are
   * otherwise saved a moment after each change) and returns what a reload would still lose.
   * Layouts, indicators, scripts on the chart, the watchlist and alerts are saved as they change.
   */
  prepareReload(): string[] {
    this.saveDrawings();
    this.scriptPanel?.saveDraft();
    const lost: string[] = [];
    if (this.shared?.storage.temporary) lost.push('공유받은 차트는 고친 내용 없이 링크 그대로 다시 열립니다. 먼저 [내 차트로 저장]을 눌러 저장하세요.');
    if (this.features.replayActive()) lost.push('바 리플레이가 끝납니다.');
    return lost;
  }

  private persistLayout(): void {
    if (!this.store.saveLayout(this.layout)) this.toast('화면 배치를 브라우저에 저장하지 못했습니다', 'error');
  }

  // ---------------------------------------------------------------- keyboard

  private bindKeys(): void {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const modal = topModal();
        if (modal) {
          e.preventDefault();
          modal.close();
          return;
        }
        if (this.pendingDrawing) {
          this.cancelTool();
          return;
        }
      }
      if (isTypingTarget(e.target) || topModal()) return;

      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        // Alt changes e.key on macOS (Alt+H gives "˙"), so match on the physical key code.
        const code = e.code || (/^[a-z]$/i.test(e.key) ? `Key${e.key.toUpperCase()}` : /^[0-9]$/.test(e.key) ? `Digit${e.key}` : '');
        const tool = DRAWING_TOOLS.find((t) => t.shortcut === code);
        if (tool) {
          e.preventDefault();
          this.startTool(tool.overlay);
          return;
        }
        const digit = /^Digit([1-9])$/.exec(code);
        if (digit) {
          const tf = this.tfFavorites[Number(digit[1]) - 1];
          if (tf) {
            e.preventDefault();
            this.setTimeframe(tf);
          }
          return;
        }
        if (code === 'KeyR') {
          e.preventDefault();
          this.goToNow();
          return;
        }
        if (code === 'KeyL') {
          e.preventDefault();
          this.toggleTheme();
          return;
        }
        if (code === 'KeyM') {
          e.preventDefault();
          this.toggleMagnet();
          return;
        }
        if (code === 'KeyI') {
          e.preventDefault();
          this.indicatorPanel.open();
          return;
        }
        if (code === 'KeyC') {
          e.preventDefault();
          const { type } = this.setChartStyle({ type: nextChartType(this.chartStyle().type) });
          this.toast(CHART_TYPE_LABELS[type]);
          return;
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.code === 'KeyZ') {
        e.preventDefault();
        this.undoDrawing();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.code === 'BracketRight' || e.code === 'BracketLeft') && this.selectedDrawing) {
        e.preventDefault();
        const up = e.code === 'BracketRight';
        const id = this.selectedDrawing;
        this.arrangeDrawings(this.group.has(id) && this.group.size > 1 ? [...this.group] : [id], up ? (e.shiftKey ? 'front' : 'forward') : e.shiftKey ? 'back' : 'backward');
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && ((e.shiftKey && e.code === 'KeyZ') || (!e.shiftKey && e.code === 'KeyY'))) {
        e.preventDefault();
        this.redoDrawing();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.code === 'KeyC' && this.selectedDrawing && !window.getSelection()?.toString()) {
        e.preventDefault();
        this.copyDrawings(true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.code === 'KeyV' && this.loadClipboard()) {
        e.preventDefault();
        this.pasteDrawings();
        return;
      }
      if (e.ctrlKey || e.metaKey) return;

      if ((e.key === 'Delete' || e.key === 'Backspace') && this.selectedDrawing) {
        e.preventDefault();
        this.deleteSelected();
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        this.indicatorPanel.open();
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        this.helpModal.open();
        return;
      }
      if (/^[a-zA-Z0-9]$/.test(e.key)) {
        e.preventDefault();
        this.symbolSearch.open(e.key.toUpperCase());
      }
    });
  }

  private buildHelp() {
    const modal = createModal('키보드 단축키', { className: 'modal-small' });
    const rows: Array<[string, string]> = [
      ['아무 글자나 숫자', '종목 검색'],
      ['/ or Alt+I', '지표'],
      ['Alt+1 ... Alt+7', '기간 1분 ~ 1주'],
      ...DRAWING_TOOLS.filter((t) => t.shortcut).map((t): [string, string] => [shortcutLabel(t.shortcut!), t.label]),
      ['Alt+M', '자석 켜기/끄기'],
      ['Alt+C', '다음 차트 종류'],
      ['Delete / Backspace', '선택한 드로잉 지우기'],
      ['Ctrl+Z', '드로잉 실행 취소'],
      ['Ctrl+Y · Ctrl+Shift+Z', '드로잉 다시 실행'],
      ['Ctrl+] · Ctrl+[', '선택한 드로잉 앞으로 · 뒤로 (Shift: 맨 앞·맨 뒤)'],
      ['메모 더블클릭', '메모 글 고치기'],
      ['Esc', '그리기 취소 또는 창 닫기'],
      ['Alt+L', '밝게/어둡게'],
      ['Alt+W', '관심종목 보이기/숨기기'],
      ['Alt+K', '이 차트 링크 공유'],
      ['?', '이 목록'],
    ];
    modal.body.append(
      h('table', { class: 'shortcuts' }, h('tbody', {}, ...rows.map(([k, v]) => h('tr', {}, h('td', {}, h('kbd', {}, k)), h('td', {}, v))))),
    );
    return modal;
  }

  /**
   * A small, stable handle for scripts and future agent tooling. Week 3 wires this to the
   * MCP bridge; for now it is handy for debugging from the console.
   */
  private exposeForAutomation(): void {
    (window as unknown as Record<string, unknown>)[APP.id] = {
      getState: () => ({
        ...this.layout,
        chartType: this.chartStyle().type,
        scale: this.chartStyle().scale,
        drawings: this.serializeDrawings(),
        bars: this.chart.getDataList().length,
        lastPrice: this.lastPrice,
      }),
      setSymbol: async (symbol: string, sourceId = this.layout.source) => {
        const list = await loadSymbols(getSource(sourceId), this.storage);
        const meta = list.find((s) => s.symbol === symbol);
        if (!meta) throw new Error(`Unknown symbol ${symbol}`);
        this.setSymbol(sourceId, meta);
      },
      setTimeframe: (tf: TimeframeId) => {
        if (!getTimeframe(tf)) throw new Error(`Unknown timeframe ${tf}. Use one of ${TIMEFRAMES.map((t) => t.id).join(', ')}`);
        this.setTimeframe(tf);
      },
      /** { type, scale }: type is candles, hollow_candles, bars, line, area or heikin_ashi; scale is normal, log or percent. */
      setChartStyle: (style: { type?: unknown; scale?: unknown }) => this.setChartStyle(parseChartStyleChange(style ?? {})),
      addIndicator: (name: string, params?: number[]) => this.addIndicator(name, params),
      removeIndicator: (id: string) => this.removeIndicator(id),
      listIndicators: () => this.indicators.map((i) => ({ ...i })),
      draw: (name: string, points: Array<{ timestamp: number; value: number }>, text?: string) => {
        const top = Math.max(0, ...this.chart.getOverlays({ groupId: DRAWINGS_GROUP }).map((o) => o.zLevel ?? 0).filter((z) => z < 1e6));
        const id = this.chart.createOverlay({
          name,
          groupId: DRAWINGS_GROUP,
          zLevel: top + 1,
          points,
          extendData: text ? { text } : undefined,
          ...this.overlayHandlers(),
        });
        this.noteCreated(id);
        this.saveDrawings();
        return id;
      },
      compare: {
        /** Compared symbols with their color, last close and change since the first bar on screen. */
        list: () => this.compareReport(),
        add: (symbol: string, source = this.layout.source) => this.addCompare({ source, symbol }),
        remove: (symbol: string, source?: string) =>
          (this.layout.compare ?? []).filter((c) => c.symbol === symbol && (source === undefined || c.source === source)).filter((c) => this.removeCompare(c)).length,
        clear: () => this.clearCompare(),
      },
      chart: () => this.chart,
    };
  }

  // ---------------------------------------------------------------- compare

  /** Restores the compared symbols of the saved layout. */
  private initCompare(): void {
    this.compare = new CompareController({
      chart: () => this.chart,
      paneId: CANDLE_PANE,
      feeds: this.feeds,
      timeframe: () => this.layout.timeframe,
      onChange: (list) => {
        this.layout = { ...this.layout, compare: list };
        this.persistLayout();
        this.comparePanel.refresh();
      },
    });
    this.compare.restore((this.layout.compare ?? []).filter((c) => SOURCES.some((s) => s.id === c.source)));
    this.feeds.onChange(() => this.comparePanel.refresh());
    this.comparePanel.refresh();
  }

  compareReport(): CompareReport[] {
    return this.compare?.report() ?? [];
  }

  /**
   * Draws another symbol over the main chart. The first one switches a normal price scale to
   * percent, so the lines and the chart are read as change from the left edge.
   */
  async addCompare(item: CompareSymbol): Promise<{ report: CompareReport; scaled: boolean }> {
    const compare = this.compare;
    if (!compare) throw new Error('차트가 아직 준비되지 않았습니다');
    if (!SOURCES.some((s) => s.id === item.source)) throw new Error(`Unknown data source ${item.source}`);
    if (compare.has(item)) throw new Error(`${item.symbol} on ${getSource(item.source).name} is already compared`);
    if (compare.size >= MAX_COMPARE) throw new Error(`At most ${MAX_COMPARE} symbols can be compared. Remove one first.`);
    const scaled = compare.size === 0 && this.chartStyle().scale === 'normal';
    const added = compare.add(item);
    if (scaled) {
      this.setChartStyle({ scale: 'percent' });
      this.layout = { ...this.layout, compareScale: true };
      this.persistLayout();
    }
    return { report: await added, scaled };
  }

  /** Removes a compared symbol; the last one takes the scale back to normal if adding it changed it. */
  removeCompare(item: CompareSymbol): boolean {
    const removed = this.compare?.remove(item) ?? false;
    if (removed) this.afterCompareRemoved();
    return removed;
  }

  clearCompare(): number {
    const count = this.compare?.clear() ?? 0;
    if (count) this.afterCompareRemoved();
    return count;
  }

  private afterCompareRemoved(): void {
    if (this.compare?.size === 0 && this.layout.compareScale && this.chartStyle().scale === 'percent') this.setChartStyle({ scale: 'normal' });
  }

  // ---------------------------------------------------------------- scripts

  private scripts: ScriptManager | null = null;
  private scriptPanel: ScriptPanel | null = null;
  private scriptPanelLoading: Promise<ScriptPanel> | null = null;
  private readonly scriptsBtn = h('button', { class: 'tb-btn', title: '스크립트 편집기 — 지표 직접 작성 (Alt+S)' }, h('span', { class: 'tb-icon', html: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14"/></svg>' }), h('span', { class: 'tb-label' }, '스크립트'));

  /**
   * One-time switch to s.candle's own indicator set: the user's 5-line EMA script and RSI divergence
   * replace the stock EMA(20, 50, 200). Runs once per browser, so later changes the user makes stay.
   */
  /**
   * US stocks and the dollar-won rate now come from 한국투자증권. Drawings imported from
   * TradingView were filed under Twelve Data; copy them to the KIS symbol once (only where that
   * symbol has none yet). The Twelve Data copies stay.
   */
  private moveUsDrawingsToKis(): void {
    const FLAG = 'scandle.kis-us.v1';
    try {
      if (this.storage.getItem(FLAG) === '1') return;
      const keys: string[] = [];
      for (let i = 0; i < (this.storage as Storage).length; i++) {
        const k = (this.storage as Storage).key?.(i);
        if (k) keys.push(k);
      }
      for (const k of keys) {
        const m = /^[^:]+:drawings:twelvedata:(.+)$/.exec(k);
        if (!m) continue;
        const from = m[1];
        const to = from === 'USD/KRW' ? 'USDKRW' : /^[A-Z][A-Z.]{0,9}$/.test(from) ? from : null;
        if (!to || this.store.loadDrawings('kis', to).length > 0) continue;
        this.store.saveDrawings('kis', to, this.store.loadDrawings('twelvedata', from));
        this.store.saveFolders('kis', to, this.store.loadFolders('twelvedata', from));
      }
      this.storage.setItem(FLAG, '1');
    } catch {
      /* storage blocked: nothing to move */
    }
  }

  private applyPersonalDefaults(): void {
    const FLAG = 'scandle.defaults.v1';
    try {
      if (this.storage.getItem(FLAG) === '1') return;
    } catch {
      return;
    }
    const wanted = PERSONAL_DEFAULT_SCRIPTS.map((name, i) => ({ id: `default-${i + 1}`, source: EXAMPLES.find((e) => e.name === name)?.source ?? '' })).filter((r) => r.source);
    const scripts = [...(this.layout.scripts ?? [])];
    for (const w of wanted) if (!scripts.some((r) => r.source === w.source)) scripts.push({ ...w, inputs: {} });
    const indicators = this.layout.indicators.filter((i) => !(i.name === 'EMA' && i.params.join(',') === '20,50,200'));
    this.layout = { ...this.layout, indicators, scripts };
    this.store.saveLayout(this.layout);
    try {
      this.storage.setItem(FLAG, '1');
    } catch {
      /* storage unavailable: runs again next time, which changes nothing */
    }
  }

  /** Sets up user scripts: restores saved ones, adds the toolbar button and the automation API. */
  private initScripts(): void {
    const manager = new ScriptManager({
      chart: () => this.chart,
      candlePaneId: CANDLE_PANE,
      symbol: () => symbolContext(this.layout.symbol, getTimeframe(this.layout.timeframe)?.ms ?? 3_600_000, this.meta?.pricePrecision ?? 2, this.layout.source),
      feeds: this.feeds,
      persist: (records) => {
        this.layout = { ...this.layout, scripts: records };
        this.persistLayout();
      },
      toast: (message, kind) => this.toast(message, kind),
    });
    this.scripts = manager;
    manager.restore(this.layout.scripts ?? []);
    manager.onChange(() => {
      // Every script on a chart is kept in "내 스크립트", so it can be added again later.
      for (const info of manager.list()) if (!info.error && info.title) saveToLibrary(info.title, info.source);
      this.indicatorPanel.refresh();
      this.objectTree.refresh();
    });

    // The script editor opens from 지표 (+ 스크립트 추가, ✎) and Alt+S; no toolbar button.
    // 차트 스냅샷: Ctrl+Alt+S downloads, Ctrl+Shift+S copies (as in TradingView).
    document.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyS' || !(e.ctrlKey || e.metaKey) || topModal() || isTypingTarget(e.target)) return;
      if (e.altKey && !e.shiftKey) {
        e.preventDefault();
        void this.saveImage();
      } else if (e.shiftKey && !e.altKey) {
        e.preventDefault();
        void this.copyImage();
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyS' && !topModal()) {
        e.preventDefault();
        void this.toggleScriptEditor();
      }
    });

    const api = scriptApi(manager);
    const runScript = api.runScript;
    // A strategy run from automation opens its results, so the user sees what the agent did.
    api.runScript = async (source, options) => {
      const res = await runScript(source, options);
      if (res.ok && res.id && 'backtest' in res) void this.showStrategyResults(res.id);
      return res;
    };
    const handle = (window as unknown as Record<string, unknown>)[APP.id];
    if (handle && typeof handle === 'object') Object.assign(handle, api);
  }

  async showStrategyResults(scriptId?: string): Promise<void> {
    const panel = await this.loadScriptPanel();
    panel.showStrategy(scriptId);
  }

  private loadScriptPanel(): Promise<ScriptPanel> {
    if (this.scriptPanel) return Promise.resolve(this.scriptPanel);
    this.scriptPanelLoading ??= import('./ui/scriptPanel').then(({ createScriptPanel }) => {
      const panel = createScriptPanel({ manager: this.scripts!, storage: this.storage, toast: (m, k) => this.toast(m, k),
        onVisibilityChange: (open) => this.scriptsBtn.classList.toggle('active', open),
        onShowTime: (time) => this.chart.scrollToTimestamp(time, 200),
      });
      this.root.querySelector('.workspace')?.after(panel.root);
      this.scriptPanel = panel;
      return panel;
    });
    return this.scriptPanelLoading;
  }

  async openScriptSource(source: string, note?: string): Promise<void> {
    const panel = await this.loadScriptPanel();
    panel.openSource(source, note);
  }

  /** Indicator dialog groups: the user's saved scripts and the bundled script examples. */
  private scriptCatalog(q: string, rerender: () => void, part: 'mine' | 'examples' | 'favs', favKeys: string[] = []): Node[] {
    const match = (t: string) => !q || t.toLowerCase().includes(q);
    const addSource = (source: string, title: string) => {
      if (this.scripts?.list().some((x) => x.source.trim() === source.trim() || x.title === title)) {
        this.toast(`${title}은(는) 이미 차트에 있습니다`);
        return;
      }
      const r = this.scripts?.add(source);
      if (r && !r.ok) this.toast(`${title}: ${r.error ?? '추가하지 못했습니다'}`, 'error');
      else this.toast(`${title} 추가`);
      rerender();
    };
    const item = (title: string, label: string, source: string, removable: boolean, favKey: string) =>
      h(
        'div',
        { class: 'catalog-item script-item', role: 'button', tabindex: '0', title: `${title} 추가`, onclick: () => addSource(source, title) },
        h('span', { class: 'catalog-name' }, title),
        h('span', { class: 'catalog-label muted' }, label),
        h('button', {
          class: 'icon-btn tiny',
          title: '스크립트 편집기에서 열기',
          onclick: (e: Event) => {
            e.stopPropagation();
            this.indicatorPanel.close();
            void this.openScriptSource(source, `"${title}"을(를) 불러왔습니다. 고친 뒤 [차트에 추가]를 누르세요.`);
          },
        }, '✎'),
        ...(removable
          ? [h('button', {
              class: 'icon-btn tiny',
              title: '내 스크립트에서 지우기',
              onclick: (e: Event) => {
                e.stopPropagation();
                if (!window.confirm(`"${title}"을(를) 내 스크립트에서 지울까요? (차트에 있는 것은 그대로입니다)`)) return;
                removeFromLibrary(title);
                rerender();
              },
            }, '×')]
          : []),
        starButton(favKey, rerender),
        h('span', { class: 'catalog-add' }, '+'),
      );
    if (part === 'favs') {
      const out: Node[] = [];
      for (const key of favKeys) {
        if (key.startsWith('m:')) {
          const x = libraryScripts().find((s) => s.title === key.slice(2));
          if (x && match(x.title)) out.push(item(x.title, '', x.source, false, key));
        } else if (key.startsWith('e:')) {
          const x = EXAMPLES.find((s) => s.name === key.slice(2));
          if (x && match(x.name)) out.push(item(x.name, '예제', x.source, false, key));
        }
      }
      return out;
    }
    const mine = part === 'mine' ? libraryScripts().filter((x) => match(x.title)) : [];
    const examples = part === 'examples' ? EXAMPLES.filter((x) => match(x.name)) : [];
    const out: Node[] = [];
    if (mine.length) out.push(h('div', { class: 'catalog-group' }, h('div', { class: 'catalog-title muted' }, '내 스크립트'), ...mine.map((x) => item(x.title, '', x.source, true, `m:${x.title}`))));
    if (examples.length) out.push(h('div', { class: 'catalog-group' }, h('div', { class: 'catalog-title muted' }, '스크립트 예제'), ...examples.map((x) => item(x.name, '예제', x.source, false, `e:${x.name}`))));
    return out;
  }

  async openScriptEditor(scriptId?: string): Promise<void> {
    const panel = await this.loadScriptPanel();
    panel.open(scriptId);
  }

  async toggleScriptEditor(): Promise<void> {
    const panel = await this.loadScriptPanel();
    panel.toggle();
  }

  // ---------------------------------------------------------------- CSV import

  /** Imported files open on the main chart; deleting the one on the chart switches back to the default market. */
  private initCsvImport(): void {
    setCsvImportHandler((sourceId, meta) => {
      const d = csvStore().get(meta.symbol);
      this.setSymbol(sourceId, meta);
      if (d) this.toast(`${d.name}: ${getTimeframe(d.timeframe)!.label} 봉 ${d.bars.toLocaleString('en-US')}개`);
    });
    const wrap = this.root.querySelector<HTMLElement>('.chart-wrap');
    if (wrap) bindCsvDrop(wrap);
    csvStore().onChange(() => {
      if (this.layout.source !== CSV_SOURCE_ID || csvStore().get(this.layout.symbol)) return;
      void this.lookupMeta(DEFAULT_LAYOUT.source, DEFAULT_LAYOUT.symbol).then((meta) =>
        this.setSymbol(DEFAULT_LAYOUT.source, meta ?? { symbol: DEFAULT_LAYOUT.symbol, base: 'BTC', quote: 'USDT', pricePrecision: 2, volumePrecision: 5 }),
      );
    });
  }

  // ---------------------------------------------------------------- data sources

  /** Adds the Data sources button and reloads the main chart when its source's key changes. */
  private initDataSources(): void {
    const status = this.root.querySelector('.topbar .status');
    const button = createDataSourcesButton();
    status?.before(button);
    status?.before(createSyncButton());
    // Phones: the small cloud button is hidden; cloud sync is the last row of the More menu instead.
    this.topbar.addMenuEnd({
      icon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 9.1 4.5 4.5 0 0 0 7 18z"/></svg>',
      label: syncStatusText,
      show: () => window.matchMedia('(max-width: 640px)').matches,
      run: openSyncDialog,
    });
    this.topbar.add({ id: 'data', el: button });
    keyStore().onChange((sourceId) => {
      if (sourceId === this.layout.source) this.chart.resetData();
    });
  }
}
