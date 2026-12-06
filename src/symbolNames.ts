/**
 * Names of symbols seen in this app (삼성전자 for 005930), by source. Kept in storage, synced, so
 * lists that only hold codes (alerts, server Telegram messages) can show the name too.
 */
const KEY = 'scandle.symnames';

function read(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown;
    return v && typeof v === 'object' ? (v as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function rememberName(source: string, symbol: string, name: string | undefined): void {
  const n = name?.trim();
  if (!n || n === symbol) return;
  const all = read();
  const k = `${source}:${symbol}`;
  if (all[k] === n) return;
  all[k] = n;
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage full or blocked */
  }
}

export function nameOf(source: string, symbol: string): string | undefined {
  return read()[`${source}:${symbol}`];
}

/** "삼성전자 005930", or the code alone when no name is known. */
export function withName(source: string, symbol: string): string {
  const n = nameOf(source, symbol);
  return n ? `${n} ${symbol}` : symbol;
}
