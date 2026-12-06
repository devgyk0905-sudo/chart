import { CUSTOM_UNITS, TIMEFRAMES, addCustomTimeframe, isTimeframeId, removeCustomTimeframe, type CustomUnit, type TimeframeId } from '../data/timeframes';
import { createModal } from './modal';
import { h } from './dom';

const FAV_KEY = 'scandle.tf.favorites';
export const DEFAULT_FAVORITES: readonly TimeframeId[] = ['4h', '1D', '1W', '1M'];

export function loadFavorites(): TimeframeId[] {
  try {
    // Once: the top bar starts again from 4시·날·주·달.
    if (localStorage.getItem('scandle.tf.favorites.reset1') !== '1') {
      localStorage.setItem('scandle.tf.favorites.reset1', '1');
      localStorage.setItem(FAV_KEY, JSON.stringify(DEFAULT_FAVORITES));
    }
    // Once: the bar starts from the new default (4시·날·주·달), stars added later stay.
    if (localStorage.getItem('scandle.tf.favorites.v2') !== '1') {
      localStorage.setItem('scandle.tf.favorites.v2', '1');
      localStorage.setItem(FAV_KEY, JSON.stringify(DEFAULT_FAVORITES));
    }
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
          ...(tf.custom
            ? [h('button', {
                class: 'tf-star tf-remove',
                title: '커스텀 기간 지우기',
                'aria-label': `${tf.label} 지우기`,
                onclick: (e: Event) => {
                  e.stopPropagation();
                  removeCustomTimeframe(tf.id);
                  favs.delete(tf.id);
                  const ids = TIMEFRAMES.map((t) => t.id).filter((id) => favs.has(id));
                  saveFavorites(ids);
                  opts.favoritesChanged(ids);
                  close();
                },
              }, '×')]
            : []),
          star,
        ),
      );
    }
  }
  menu.append(
    h('button', {
      class: 'tf-add',
      type: 'button',
      onclick: () => {
        close();
        openCustomDialog((id) => opts.pick(id));
      },
    }, '+ 커스텀 기간 넣기'),
  );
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

/** TradingView's 커스텀 인터벌 넣기: a unit and a number; the new size is picked right away. */
function openCustomDialog(pick: (id: TimeframeId) => void): void {
  const modal = createModal('커스텀 기간 넣기', { className: 'modal-small tf-custom' });
  const unit = h('select', { class: 'text-input' }, ...CUSTOM_UNITS.map(([v, t]) => h('option', { value: v, selected: v === 'm' }, t))) as HTMLSelectElement;
  const n = h('input', { class: 'text-input', type: 'number', min: '1', step: '1', inputmode: 'numeric', placeholder: '예: 45' }) as HTMLInputElement;
  const err = h('p', { class: 'small tf-custom-err' });
  const add = h('button', { class: 'btn btn-primary', type: 'button', disabled: true }, '넣기') as HTMLButtonElement;
  const done = () => {
    modal.close();
    modal.root.remove();
  };
  n.addEventListener('input', () => {
    add.disabled = n.value.trim() === '';
    err.textContent = '';
  });
  const submit = () => {
    const r = addCustomTimeframe(unit.value as CustomUnit, Number(n.value));
    if ('error' in r) {
      err.textContent = r.error;
      return;
    }
    done();
    pick(r.id);
  };
  add.addEventListener('click', submit);
  n.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !add.disabled) submit();
  });
  modal.body.append(
    h('label', { class: 'tf-custom-row' }, h('span', {}, '단위'), unit),
    h('label', { class: 'tf-custom-row' }, h('span', {}, '간격'), n),
    h('p', { class: 'muted small' }, '분·시간은 1분·5분·15분·1시간·4시간 봉을, 날은 일봉, 주는 주봉, 달은 월봉을 묶어 만듭니다. 시간·날 봉의 시작 시각은 UTC 기준입니다.'),
    err,
    h('div', { class: 'modal-actions' }, h('button', { class: 'btn', type: 'button', onclick: done }, '취소'), add),
  );
  modal.open();
  requestAnimationFrame(() => n.focus());
}
