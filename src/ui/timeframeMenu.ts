import { TIMEFRAMES, isTimeframeId, type TimeframeId } from '../data/timeframes';
import { h } from './dom';

const FAV_KEY = 'scandle.tf.favorites';
export const DEFAULT_FAVORITES: readonly TimeframeId[] = ['1m', '5m', '15m', '1h', '4h', '1D', '1W', '1M', '6M'];

export function loadFavorites(): TimeframeId[] {
  try {
    const raw = JSON.parse(localStorage.getItem(FAV_KEY) ?? 'null') as unknown;
    if (Array.isArray(raw)) {
      const ids = raw.filter(isTimeframeId);
      if (ids.length > 0) return TIMEFRAMES.map((t) => t.id).filter((id) => ids.includes(id));
    }
  } catch {
    /* storage blocked */
  }
  return [...DEFAULT_FAVORITES];
}

function saveFavorites(ids: TimeframeId[]): void {
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify(ids));
  } catch {
    /* storage blocked */
  }
}

const STAR = (on: boolean) =>
  `<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>`;

/**
 * TradingView-style timeframe menu: every bar size grouped by 분 / 시간 / 날, each with a star.
 * Starred sizes are the buttons on the top bar.
 */
export function openTimeframeMenu(opts: {
  anchor: HTMLElement;
  current: TimeframeId;
  allowed: readonly TimeframeId[];
  favorites: TimeframeId[];
  pick: (id: TimeframeId) => void;
  favoritesChanged: (ids: TimeframeId[]) => void;
}): () => void {
  const favs = new Set(opts.favorites);
  const groups = ['분', '시간', '날'] as const;
  const menu = h('div', { class: 'tf-menu', role: 'menu' });
  const close = () => {
    menu.remove();
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('keydown', onKey, true);
  };
  const outside = (e: Event) => {
    if (!menu.contains(e.target as Node) && e.target !== opts.anchor && !opts.anchor.contains(e.target as Node)) close();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };
  for (const g of groups) {
    menu.append(h('div', { class: 'tf-menu-title' }, g));
    for (const tf of TIMEFRAMES.filter((t) => t.group === g)) {
      const ok = opts.allowed.includes(tf.id);
      const star = h('button', {
        class: `tf-star${favs.has(tf.id) ? ' on' : ''}`,
        title: favs.has(tf.id) ? '위 막대에서 빼기' : '위 막대에 고정',
        'aria-label': `${tf.label} 즐겨찾기`,
        html: STAR(favs.has(tf.id)),
        onclick: (e: Event) => {
          e.stopPropagation();
          if (favs.has(tf.id)) {
            if (favs.size === 1) return;
            favs.delete(tf.id);
          } else favs.add(tf.id);
          star.classList.toggle('on', favs.has(tf.id));
          star.innerHTML = STAR(favs.has(tf.id));
          const ids = TIMEFRAMES.map((t) => t.id).filter((id) => favs.has(id));
          saveFavorites(ids);
          opts.favoritesChanged(ids);
        },
      });
      menu.append(
        h(
          'div',
          {
            class: `tf-menu-item${tf.id === opts.current ? ' active' : ''}${ok ? '' : ' disabled'}`,
            role: 'menuitem',
            title: ok ? '' : '이 종목에서는 볼 수 없는 봉입니다',
            onclick: () => {
              if (!ok) return;
              opts.pick(tf.id);
              close();
            },
          },
          h('span', {}, tf.label),
          star,
        ),
      );
    }
  }
  document.body.append(menu);
  const r = opts.anchor.getBoundingClientRect();
  menu.style.left = `${Math.max(4, Math.min(r.left, window.innerWidth - menu.offsetWidth - 4))}px`;
  menu.style.top = `${r.bottom + 4}px`;
  setTimeout(() => {
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', onKey, true);
  }, 0);
  return close;
}
