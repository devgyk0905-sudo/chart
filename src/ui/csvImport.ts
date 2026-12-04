/**
 * Import CSV dialog and drag and drop. A file is read and parsed in the browser, the user
 * names the dataset, and it is saved locally and opened on the chart.
 */
import './dataSources.css';
import { CSV_SOURCE_ID, CsvError, combineParsed, csvStore, datasetMeta, parseCsv, type CsvParseResult } from '../data/csv';
import { getTimeframe } from '../data/timeframes';
import type { SymbolMeta } from '../data/types';
import { h } from './dom';
import { createModal, type Modal } from './modal';

/** Files larger than this are refused before reading; they could not be stored anyway. */
const MAX_FILE_BYTES = 40_000_000;

export const CSV_ICON =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M12 18v-6M9 15l3 3 3-3"/></svg>';

let onImported: ((sourceId: string, meta: SymbolMeta) => void) | null = null;

/** Where a finished import goes: normally the main chart's setSymbol. */
export function setCsvImportHandler(fn: (sourceId: string, meta: SymbolMeta) => void): void {
  onImported = fn;
}

/** Shows an imported dataset on the main chart. */
export function openImportedDataset(meta: SymbolMeta): void {
  onImported?.(CSV_SOURCE_ID, meta);
}

export function csvBadge(): HTMLElement {
  return h('span', { class: 'mk-badge mk-csv' }, 'CSV');
}

const day = (t: number) => new Date(t).toISOString().slice(0, 10);
const plural = (n: number, word: string) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;

/** One line about what a parse found, for the dialog and tests. */
export function describeParse(r: CsvParseResult): string {
  const tf = getTimeframe(r.timeframe)!.label;
  const c = r.candles;
  const parts = [`${plural(c.length, 'bar')} of ${tf}, ${day(c[0].time)} to ${day(c[c.length - 1].time)}.`];
  if (r.resampled) parts.push(`The file's bars were combined into ${tf} bars.`);
  if (r.malformed) parts.push(`${plural(r.malformed, 'malformed row')} skipped.`);
  if (r.duplicates) parts.push(`${plural(r.duplicates, 'repeated time')} dropped (the last row was kept).`);
  return parts.join(' ');
}

let modal: Modal | null = null;
let showFile: ((file: File | File[]) => void) | null = null;
let reset: (() => void) | null = null;

function ensureModal(): Modal {
  if (modal) return modal;
  const m = createModal('Import CSV', { className: 'modal-small modal-csv' });
  let parsed: CsvParseResult | null = null;
  let seq = 0;

  const fileInput = h('input', { type: 'file', multiple: true, accept: '.csv,.txt,.tsv,text/csv,text/plain', class: 'csv-file', 'aria-label': 'CSV file' }) as HTMLInputElement;
  const fileName = h('span', { class: 'csv-file-name muted small' }, 'No file chosen');
  const summary = h('p', { class: 'ds-status small', role: 'status' });
  const nameInput = h('input', { class: 'text-input csv-name', type: 'text', maxlength: 60, placeholder: 'Name, e.g. BTC daily', 'aria-label': 'Dataset name', spellcheck: 'false' }) as HTMLInputElement;
  const importBtn = h('button', { class: 'btn btn-primary', type: 'button', disabled: true }, 'Import') as HTMLButtonElement;

  const setSummary = (text: string, kind: 'ok' | 'error' | 'info') => {
    summary.textContent = text;
    summary.className = `ds-status small ds-${kind}`;
  };

  /** One file, or several pieces of one market's history chosen together (Ctrl+click in the file picker). */
  const load = async (input: File | File[]) => {
    const files = Array.isArray(input) ? input : [input];
    if (files.length === 0) return;
    const mySeq = ++seq;
    parsed = null;
    importBtn.disabled = true;
    fileName.textContent = files.length === 1 ? files[0].name : `${files.length}개 파일 (하나로 합칩니다)`;
    if (!nameInput.value.trim() || nameInput.dataset.auto === '1') {
      nameInput.value = files[0].name.replace(/\.(csv|txt|tsv)$/i, '').replace(/\.\d{8}-\d{8}$/, '').slice(0, 60);
      nameInput.dataset.auto = '1';
    }
    const big = files.find((f) => f.size > MAX_FILE_BYTES);
    if (big) {
      setSummary(`${big.name} is ${(big.size / 1_000_000).toFixed(0)} MB. Files up to ${MAX_FILE_BYTES / 1_000_000} MB can be read.`, 'error');
      return;
    }
    setSummary('Reading...', 'info');
    try {
      const parts: CsvParseResult[] = [];
      for (const f of files) {
        try {
          parts.push(parseCsv(await f.text()));
        } catch (error) {
          throw new CsvError(`${f.name}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      if (mySeq !== seq) return;
      const all = combineParsed(parts);
      parsed = all;
      const range = `${new Date(all.candles[0].time).toISOString().slice(0, 10)} ~ ${new Date(all.candles[all.candles.length - 1].time).toISOString().slice(0, 10)}`;
      setSummary(`${files.length > 1 ? `${files.length}개 파일을 합쳤습니다. ` : ''}${range}. ${describeParse(all)}`, 'ok');
      importBtn.disabled = false;
    } catch (error) {
      if (mySeq !== seq) return;
      setSummary(error instanceof CsvError ? error.message : `Could not read the file: ${error instanceof Error ? error.message : String(error)}`, 'error');
    }
  };

  const target = h('select', { class: 'text-input', 'aria-label': '저장할 곳' }) as HTMLSelectElement;
  const fillTargets = () => {
    target.replaceChildren(
      h('option', { value: '' }, '새 데이터로 저장'),
      ...csvStore()
        .list()
        .map((d) => h('option', { value: d.symbol }, `기존 데이터에 이어 붙이기: ${d.name} (${new Date(d.first).toISOString().slice(0, 10)} ~ ${new Date(d.last).toISOString().slice(0, 10)})`)),
    );
  };
  target.addEventListener('change', () => {
    nameInput.disabled = !!target.value;
  });

  const save = () => {
    if (!parsed) return;
    try {
      const dataset = target.value ? csvStore().merge(target.value, parsed) : csvStore().save(nameInput.value, parsed);
      m.close();
      onImported?.(CSV_SOURCE_ID, datasetMeta(dataset));
    } catch (error) {
      setSummary(error instanceof Error ? error.message : String(error), 'error');
    }
  };

  fileInput.addEventListener('change', () => {
    const files = Array.from(fileInput.files ?? []);
    if (files.length) void load(files);
  });
  nameInput.addEventListener('input', () => {
    nameInput.dataset.auto = '';
  });
  nameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !importBtn.disabled) {
      e.preventDefault();
      save();
    }
  });
  importBtn.addEventListener('click', save);

  m.body.append(
    h(
      'p',
      { class: 'muted small csv-help' },
      '머리글에 날짜(time/date), 시가, 고가, 저가, 종가, 거래량(선택)이 있는 CSV. Investing.com에서 받은 파일도 그대로 됩니다. 기간을 나눠 받은 파일은 Ctrl을 누른 채 여러 개 고르면 하나로 합쳐집니다. 차트 위에 끌어다 놓아도 됩니다.',
    ),
    h('div', { class: 'csv-row' }, h('label', { class: 'btn csv-pick' }, 'Choose file', fileInput), fileName),
    summary,
    h('label', { class: 'ds-field' }, h('span', { class: 'small muted' }, '저장할 곳 (기간을 나눠 받은 파일은 기존 데이터에 이어 붙이기)'), target),
    h('label', { class: 'ds-field' }, h('span', { class: 'small muted' }, 'Name'), nameInput),
    h('p', { class: 'muted small csv-help' }, 'The data stays in this browser and does not update, so alerts on it never fire.'),
    h('div', { class: 'modal-actions' }, h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Cancel'), importBtn),
  );

  showFile = (file) => void load(file);
  reset = () => {
    seq++;
    parsed = null;
    fileInput.value = '';
    fileName.textContent = 'No file chosen';
    nameInput.value = '';
    nameInput.dataset.auto = '1';
    nameInput.disabled = false;
    fillTargets();
    importBtn.disabled = true;
    setSummary('', 'info');
  };
  modal = m;
  return m;
}

/** Opens the Import CSV dialog, reading `file` right away when one was dropped. */
export function openCsvImport(file?: File | File[]): void {
  const m = ensureModal();
  if (!m.isOpen()) reset?.();
  m.open();
  if (file) showFile?.(file);
}

const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');

/** Lets the user drop a CSV file on `target` (the chart area) to import it. */
export function bindCsvDrop(target: HTMLElement): void {
  const overlay = h('div', { class: 'csv-drop', hidden: true }, h('span', { html: CSV_ICON }), h('span', {}, 'Drop a CSV file to import it'));
  target.append(overlay);
  let depth = 0;
  target.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth++;
    overlay.hidden = false;
  });
  target.addEventListener('dragover', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  });
  target.addEventListener('dragleave', (e) => {
    if (!hasFiles(e)) return;
    depth = Math.max(0, depth - 1);
    if (depth === 0) overlay.hidden = true;
  });
  target.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth = 0;
    overlay.hidden = true;
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length) openCsvImport(files);
  });
}
