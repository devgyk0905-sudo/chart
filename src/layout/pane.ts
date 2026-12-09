import { sourceForType } from '../chart/bricks';
import { isBrickType } from '../chart/chartStyle';
import { dispose, init, type Chart, type DeepPartial, type Styles } from 'klinecharts';
import { DEFAULT_CHART_STYLE, type ChartStyle } from '../chart/chartStyle';
import { applyChartType, applyPriceScale } from '../chart/chartStyleRender';
import { INDICATORS, getIndicatorDef } from '../chart/indicators';
import { createDataLoader } from '../chart/loader';
import { cachedSymbols, getSource } from '../data/sources';
import { displayName } from '../data/search';
import { TIMEFRAMES, getTimeframe, type TimeframeId } from '../data/timeframes';
import type { Candle, SymbolMeta } from '../data/types';
import { SwitchingLoader } from '../replay/loader';
import { createKeyCover, keyGate, type KeyCover } from '../share/keyGate';
import type { KeyValueStorage, Theme } from '../store/layout';
import { createChartStyleControl, type ChartStyleControl } from '../ui/chartStyleMenu';
import { h, ICONS } from '../ui/dom';
import type { ActiveIndicator } from '../ui/indicatorPanel';
import type { PaneConfig } from './config';
import { KO_LOCALE } from '../chart/locale';
import { ScriptManager } from '../script/manager';
import { symbolContext } from '../script/render';
import { libraryScripts } from '../script/library';
import { EXAMPLES } from '../script/examples';
import { favorites } from '../ui/indicatorFavs';

const CANDLE_PANE = 'candle_pane';

/** What the layout manager, alerts and agent bridge need from any chart pane. */
export interface PaneHandle {
  /** 1-based position in reading order; 1 is the main chart. */
  readonly index: number;
  chart(): Chart;
  loader(): SwitchingLoader;
  info(): { source: string; symbol: string; timeframe: TimeframeId };
  setSymbol(source: string, meta: SymbolMeta): void;
  setTimeframe(tf: TimeframeId): void;
  addIndicator(name: string, params?: number[]): string | null;
  removeIndicator(id: string): void;
  indicators(): ActiveIndicator[];
  /** Timeframes the current symbol can be shown in (imported data only goes up from its own). */
  timeframes(): readonly TimeframeId[];
  /** Chart type and price scale. */
  chartStyle(): ChartStyle;
  setChartStyle(change: Partial<ChartStyle>): ChartStyle;
}

export interface SecondaryPaneDeps {
  storage: KeyValueStorage;
  theme: () => Theme;
  /** The main chart's style overrides for a theme, so every pane looks the same. */
  styles: (theme: Theme) => DeepPartial<Styles>;
  background?: () => string;
  /** The main chart canvas's light or dark, which the text colours follow. */
  canvasTheme?: () => Theme;
  onConfigChange: () => void;
  onSymbolChange: (pane: SecondaryPane) => void;
  onTimeframeChange: (pane: SecondaryPane) => void;
  onLiveCandle: (pane: SecondaryPane, candle: Candle) => void;
  openSymbolSearch: (pane: SecondaryPane) => void;
  toast: (message: string, kind?: 'info' | 'error') => void;
}

/**
 * A chart in panes 2 to 4 of a multi-chart layout. It has its own symbol, timeframe,
 * indicators and live stream, and a compact header instead of the main toolbar.
 */
export class SecondaryPane implements PaneHandle {
  readonly el: HTMLElement;
  private readonly chartEl: HTMLElement;
  private readonly symbolBtn: HTMLButtonElement;
  private readonly tfSelect: HTMLSelectElement;
  private readonly chips: HTMLElement;
  private readonly styleControl: ChartStyleControl;
  private chartRef: Chart | null = null;
  private readonly switching: SwitchingLoader;
  private meta: SymbolMeta | null = null;
  private active: ActiveIndicator[] = [];
  private disposed = false;
  private readonly keyCover: KeyCover = createKeyCover();
  private readonly offRelease: () => void;

  constructor(
    readonly index: number,
    private config: PaneConfig,
    private readonly deps: SecondaryPaneDeps,
  ) {
    this.symbolBtn = h('button', { class: 'mc-symbol', title: '종목 바꾸기', onclick: () => deps.openSymbolSearch(this) });
    this.tfSelect = h(
      'select',
      { class: 'mc-select', 'aria-label': `Timeframe for chart ${index}`, onchange: () => this.setTimeframe(this.tfSelect.value as TimeframeId) },
      ...TIMEFRAMES.map((tf) => h('option', { value: tf.id }, tf.label)),
    ) as HTMLSelectElement;
    // + 지표: a list in three parts — 즐겨찾기, 내 스크립트, 제공 지표.
    const indSelect = h('button', { class: 'mc-select mc-ind', type: 'button', 'aria-label': `${index}번 차트에 지표 추가`, 'aria-haspopup': 'menu' }, '+ 지표 ▾') as HTMLButtonElement;
    indSelect.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleIndicatorMenu(indSelect);
    });
    this.chips = h('div', { class: 'mc-chips' });
    this.styleControl = createChartStyleControl({
      get: () => this.chartStyle(),
      set: (change) => this.setChartStyle(change),
      compact: true,
      name: `chart ${index}`,
    });
    this.chartEl = h('div', { class: 'chart mc-chart' });
    this.el = h(
      'div',
      { class: 'mc-pane', dataset: { pane: String(index) } },
      h('div', { class: 'mc-head' }, h('span', { class: 'mc-num' }, String(index)), this.symbolBtn, this.tfSelect, this.styleControl.el, indSelect, this.chips),
      h('div', { class: 'mc-body' }, this.chartEl, this.keyCover.el),
    );
    this.switching = new SwitchingLoader(
      createDataLoader({
        resolve: () => ({ source: sourceForType(getSource(this.config.source), this.chartStyle().type), symbol: this.config.symbol, timeframe: this.config.timeframe }),
        onError: (message) => deps.toast(`Chart ${index}: ${message}`, 'error'),
        onLiveCandle: (candle) => deps.onLiveCandle(this, candle),
        held: (source) => keyGate().holds(source.id),
        onHeld: (source) => this.keyCover.show(source),
      }),
    );
    this.offRelease = keyGate().onRelease((id) => {
      if (id === this.config.source) void this.reloadReleased();
    });
  }

  /** Loads the chart after the user let its keyed source load. */
  private async reloadReleased(): Promise<void> {
    const { source, symbol } = this.config;
    const meta = await this.lookupMeta(source, symbol);
    if (this.disposed || this.config.source !== source || this.config.symbol !== symbol) return;
    if (meta) this.meta = meta;
    this.chartRef?.setSymbol(this.symbolInfo());
    this.renderHead();
  }

  get currentConfig(): PaneConfig {
    return { ...this.config, indicators: this.active.map((i) => ({ name: i.name, params: [...i.params] })) };
  }

  private menu: HTMLElement | null = null;
  private scripts: ScriptManager | null = null;

  private closeIndicatorMenu(): void {
    this.menu?.remove();
    this.menu = null;
  }

  private toggleIndicatorMenu(anchor: HTMLElement): void {
    if (this.menu) return this.closeIndicatorMenu();
    const search = h('input', { class: 'mc-menu-search', type: 'text', placeholder: '지표 검색', 'aria-label': '지표 검색' }) as HTMLInputElement;
    const body = h('div', { class: 'mc-menu-body' });
    const row = (label: string, sub: string, run: () => void) =>
      h('button', { class: 'mc-menu-item', type: 'button', onclick: () => (this.closeIndicatorMenu(), run()) }, h('span', { class: 'mc-menu-name' }, label), sub ? h('span', { class: 'muted small' }, sub) : null);
    const render = () => {
      const q = search.value.trim().toLowerCase();
      const ok = (...t: string[]) => !q || t.some((x) => x.toLowerCase().includes(q));
      const favKeys = favorites();
      const mine = libraryScripts();
      const fav: HTMLElement[] = [];
      for (const k of favKeys) {
        if (k.startsWith('b:')) {
          const d = getIndicatorDef(k.slice(2));
          if (d && ok(d.name, d.label)) fav.push(row(d.name, d.label, () => this.addIndicatorOnce(d.name)));
        } else if (k.startsWith('m:')) {
          const x = mine.find((m) => m.title === k.slice(2));
          if (x && ok(x.title)) fav.push(row(x.title, '스크립트', () => this.addScriptOnce(x.title, x.source)));
        } else if (k.startsWith('e:')) {
          const x = EXAMPLES.find((m) => m.name === k.slice(2));
          if (x && ok(x.name)) fav.push(row(x.name, '예제', () => this.addScriptOnce(x.name, x.source)));
        }
      }
      const scripts = mine.filter((x) => ok(x.title)).map((x) => row(x.title, '', () => this.addScriptOnce(x.title, x.source)));
      const builtIn = INDICATORS.filter((d) => ok(d.name, d.label)).map((d) => row(d.name, d.label, () => this.addIndicatorOnce(d.name)));
      const part = (title: string, items: HTMLElement[]) => (items.length ? [h('div', { class: 'mc-menu-title' }, title), ...items] : []);
      body.replaceChildren(...part('★ 즐겨찾기', fav), ...part('내 스크립트', scripts), ...part('제공 지표', builtIn));
      if (!body.children.length) body.append(h('div', { class: 'muted small mc-menu-empty' }, '맞는 지표가 없습니다'));
    };
    search.addEventListener('input', render);
    render();
    const menu = h('div', { class: 'mc-menu', role: 'menu' }, search, body);
    menu.addEventListener('pointerdown', (e) => e.stopPropagation());
    document.body.append(menu);
    const r = anchor.getBoundingClientRect();
    menu.style.left = `${Math.min(r.left, window.innerWidth - menu.offsetWidth - 8)}px`;
    menu.style.top = `${r.bottom + 4}px`;
    menu.style.maxHeight = `${Math.max(200, window.innerHeight - r.bottom - 16)}px`;
    this.menu = menu;
    search.focus();
    const close = () => {
      this.closeIndicatorMenu();
      document.removeEventListener('pointerdown', close);
    };
    setTimeout(() => document.addEventListener('pointerdown', close));
    menu.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') close();
    });
  }

  /** One of each indicator per chart; adding it again only says so. */
  private addIndicatorOnce(name: string): void {
    if (this.active.some((i) => i.name === name)) {
      this.deps.toast(`${getIndicatorDef(name)?.label ?? name}은(는) 이미 이 차트에 있습니다`);
      return;
    }
    this.addIndicator(name);
  }

  /** Scripts on this chart, run by its own script manager (made when first needed). */
  private scriptManager(): ScriptManager | null {
    if (this.scripts || !this.chartRef) return this.scripts;
    this.scripts = new ScriptManager({
      chart: () => this.chartRef!,
      candlePaneId: CANDLE_PANE,
      symbol: () => symbolContext(this.config.symbol, getTimeframe(this.config.timeframe)?.ms ?? 3_600_000, this.meta?.pricePrecision ?? 2, this.config.source),
      persist: (records) => {
        this.config = { ...this.config, ...(records.length ? { scripts: records } : { scripts: undefined }) };
        this.renderHead();
        this.deps.onConfigChange();
      },
      toast: (m, k) => this.deps.toast(m, k),
    });
    return this.scripts;
  }

  private addScriptOnce(title: string, source: string): void {
    const m = this.scriptManager();
    if (!m) return;
    if (m.list().some((x) => x.title === title || x.source.trim() === source.trim())) {
      this.deps.toast(`${title}은(는) 이미 이 차트에 있습니다`);
      return;
    }
    const r = m.add(source);
    if (!r.ok) this.deps.toast(`${title}: ${r.error ?? '추가하지 못했습니다'}`, 'error');
    this.renderHead();
  }

  chart(): Chart {
    if (!this.chartRef) throw new Error(`Chart ${this.index} is not ready`);
    return this.chartRef;
  }

  loader(): SwitchingLoader {
    return this.switching;
  }

  info() {
    return { source: this.config.source, symbol: this.config.symbol, timeframe: this.config.timeframe };
  }

  indicators(): ActiveIndicator[] {
    return this.active.map((i) => ({ ...i, params: [...i.params] }));
  }

  timeframes(): readonly TimeframeId[] {
    return getSource(this.config.source).timeframesFor?.(this.config.symbol) ?? TIMEFRAMES.map((tf) => tf.id);
  }

  /** Creates the chart once the element is in the document. */
  async mount(): Promise<void> {
    const chart = init(this.chartEl, { locale: KO_LOCALE, styles: this.deps.theme() });
    if (!chart) throw new Error(`Chart ${this.index} failed to initialise`);
    this.chartRef = chart;
    this.applyTheme(this.deps.theme());
    applyPriceScale(chart, this.chartStyle().scale);
    chart.setOffsetRightDistance(40);
    this.meta = await this.lookupMeta(this.config.source, this.config.symbol);
    if (this.disposed) return;
    chart.setSymbol(this.symbolInfo());
    chart.setPeriod(getTimeframe(this.config.timeframe)!.period);
    chart.setDataLoader(this.switching);
    const saved = this.config.indicators;
    for (const ind of saved) this.addIndicator(ind.name, ind.params.length ? ind.params : undefined, false);
    if (this.config.scripts?.length) this.scriptManager()?.restore(this.config.scripts);
    this.renderHead();
  }

  dispose(): void {
    this.disposed = true;
    this.closeIndicatorMenu();
    this.offRelease();
    this.keyCover.dispose();
    if (this.chartRef) dispose(this.chartEl);
    this.chartRef = null;
    this.el.remove();
  }

  applyTheme(pageTheme: Theme): void {
    if (!this.chartRef) return;
    const theme = this.deps.canvasTheme?.() ?? pageTheme;
    this.chartRef.setStyles(theme);
    this.chartRef.setStyles(this.deps.styles(theme));
    this.chartEl.style.background = this.deps.background?.() ?? '';
    applyChartType(this.chartRef, this.chartStyle().type);
  }

  chartStyle(): ChartStyle {
    return { type: this.config.chartType ?? DEFAULT_CHART_STYLE.type, scale: this.config.scale ?? DEFAULT_CHART_STYLE.scale };
  }

  setChartStyle(change: Partial<ChartStyle>): ChartStyle {
    const current = this.chartStyle();
    const next = { ...current, ...change };
    this.config = { ...this.config, chartType: next.type, scale: next.scale };
    if (this.chartRef && next.type !== current.type) applyChartType(this.chartRef, next.type);
    if (this.chartRef && next.type !== current.type && (isBrickType(next.type) || isBrickType(current.type))) this.chartRef.resetData();
    if (this.chartRef && next.scale !== current.scale) applyPriceScale(this.chartRef, next.scale);
    this.styleControl.refresh();
    this.deps.onConfigChange();
    return next;
  }

  private async lookupMeta(source: string, symbol: string): Promise<SymbolMeta | null> {
    const cached = cachedSymbols(getSource(source), this.deps.storage)?.find((s) => s.symbol === symbol);
    if (cached) return cached;
    if (keyGate().holds(source)) return null;
    try {
      return await Promise.race([getSource(source).getSymbol(symbol), new Promise<null>((r) => setTimeout(() => r(null), 4000))]);
    } catch {
      return null;
    }
  }

  private symbolInfo() {
    return { ticker: this.config.symbol, pricePrecision: this.meta?.pricePrecision ?? 2, volumePrecision: this.meta?.volumePrecision ?? 4 };
  }

  setSymbol(source: string, meta: SymbolMeta): void {
    if (source === this.config.source && meta.symbol === this.config.symbol) return;
    const allowed = getSource(source).timeframesFor?.(meta.symbol);
    const timeframe = !allowed || allowed.includes(this.config.timeframe) ? this.config.timeframe : allowed[0];
    const periodChanged = timeframe !== this.config.timeframe;
    this.config = { ...this.config, source, symbol: meta.symbol, timeframe };
    this.meta = meta;
    if (periodChanged) this.chartRef?.setPeriod(getTimeframe(timeframe)!.period);
    this.chartRef?.setSymbol(this.symbolInfo());
    this.renderHead();
    this.deps.onConfigChange();
    this.deps.onSymbolChange(this);
  }

  setTimeframe(tf: TimeframeId): void {
    const timeframe = getTimeframe(tf);
    if (!timeframe || tf === this.config.timeframe || !this.timeframes().includes(tf)) {
      this.renderHead();
      return;
    }
    this.config = { ...this.config, timeframe: tf };
    this.chartRef?.setPeriod(timeframe.period);
    this.renderHead();
    this.deps.onConfigChange();
    this.deps.onTimeframeChange(this);
  }

  addIndicator(name: string, params?: number[], persist = true): string | null {
    const chart = this.chartRef;
    if (!chart) return null;
    const def = getIndicatorDef(name);
    const pane = def?.pane ?? 'sub';
    const calcParams = params ?? def?.defaults ?? [];
    const id =
      pane === 'main'
        ? chart.createIndicator({ name, calcParams, paneId: CANDLE_PANE }, true)
        : chart.createIndicator({ name, calcParams }, false);
    if (!id) {
      this.deps.toast(`${name} 지표를 쓸 수 없습니다`, 'error');
      return null;
    }
    const created = chart.getIndicators({ id })[0];
    if (pane === 'sub' && created) chart.setPaneOptions({ id: created.paneId, height: 70 });
    this.active.push({ id, name, pane, params: [...((created?.calcParams as number[] | undefined) ?? calcParams)] });
    this.renderHead();
    if (persist) this.deps.onConfigChange();
    return id;
  }

  removeIndicator(id: string): void {
    this.chartRef?.removeIndicator({ id });
    this.active = this.active.filter((i) => i.id !== id);
    this.renderHead();
    this.deps.onConfigChange();
  }

  private renderHead(): void {
    const label = this.meta ? displayName(this.meta) : this.config.symbol;
    this.symbolBtn.replaceChildren(
      h('span', { html: ICONS.search, class: 'symbol-icon' }),
      h('span', { class: 'symbol-name' }, label),
      h('span', { class: 'muted mc-source' }, getSource(this.config.source).name),
    );
    this.tfSelect.value = this.config.timeframe;
    const allowed = this.timeframes();
    for (const option of Array.from(this.tfSelect.options)) option.disabled = !allowed.includes(option.value as TimeframeId);
    this.chips.replaceChildren(
      ...this.active.map((ind) =>
        h(
          'span',
          { class: 'mc-chip' },
          ind.params.length ? `${ind.name} ${ind.params.join(',')}` : ind.name,
          h('button', { class: 'mc-chip-x', title: `${ind.name} 지우기`, 'aria-label': `${ind.name} 지우기`, onclick: () => this.removeIndicator(ind.id) }, '×'),
        ),
      ),
      ...(this.scripts?.list() ?? []).map((sc) =>
        h(
          'span',
          { class: 'mc-chip' },
          sc.shortTitle || sc.title,
          h('button', { class: 'mc-chip-x', title: `${sc.title} 지우기`, 'aria-label': `${sc.title} 지우기`, onclick: () => (this.scripts?.remove(sc.id), this.renderHead()) }, '×'),
        ),
      ),
    );
  }
}
