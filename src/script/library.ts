/**
 * The user's own scripts ("내 스크립트"): every script added to a chart is kept here by its title,
 * so it can be added again from the indicator dialog. Local storage, so cloud sync carries it.
 */
const KEY = 'scandle.script.library';

export interface LibraryScript {
  title: string;
  source: string;
  /** Last saved, ms. */
  t: number;
}

export function libraryScripts(): LibraryScript[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(raw) ? (raw as LibraryScript[]).filter((x) => typeof x?.title === 'string' && typeof x?.source === 'string') : [];
  } catch {
    return [];
  }
}

function write(list: LibraryScript[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage full */
  }
}

/** Keeps the latest source of each title. */
export function saveToLibrary(title: string, source: string): void {
  const list = libraryScripts();
  const i = list.findIndex((x) => x.title === title);
  if (i >= 0 && list[i].source === source) return;
  const entry = { title, source, t: Date.now() };
  if (i >= 0) list[i] = entry;
  else list.push(entry);
  write(list);
}

export function removeFromLibrary(title: string): void {
  write(libraryScripts().filter((x) => x.title !== title));
}
