import { h } from './dom';

/** Starred indicators and scripts (kept in sync with the cloud through the scandle. prefix). */
const KEY = 'scandle.ind.favs';

export function favorites(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function isFavorite(key: string): boolean {
  return favorites().includes(key);
}

export function toggleFavorite(key: string): void {
  const list = favorites();
  const at = list.indexOf(key);
  if (at >= 0) list.splice(at, 1);
  else list.push(key);
  localStorage.setItem(KEY, JSON.stringify(list));
}

/** The star button at the end of a catalog row. */
export function starButton(key: string, rerender: () => void): HTMLElement {
  const on = isFavorite(key);
  return h(
    'span',
    {
      class: `catalog-star${on ? ' on' : ''}`,
      role: 'button',
      tabindex: '0',
      title: on ? '즐겨찾기에서 빼기' : '즐겨찾기에 추가',
      'aria-label': on ? '즐겨찾기에서 빼기' : '즐겨찾기에 추가',
      'aria-pressed': String(on),
      onclick: (e: Event) => {
        e.stopPropagation();
        toggleFavorite(key);
        rerender();
      },
      onkeydown: (e: KeyboardEvent) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        e.stopPropagation();
        toggleFavorite(key);
        rerender();
      },
    },
    on ? '★' : '☆',
  );
}
