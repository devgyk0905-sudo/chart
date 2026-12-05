/**
 * Drag motion shared by the app's reorderable lists:
 * - lift: the dragged rows float under the pointer as a shadowed copy, slightly raised;
 * - placeholder: where they will land is kept as a dashed outline;
 * - flip: other rows slide into their new places instead of jumping;
 * - auto-scroll: holding near the top or bottom edge scrolls the list;
 * - settle / cancel: on release the copy glides into place; Esc sends it back to where it began.
 */

const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** Moves children of `container` with `mutate`, then slides every row from its old place to its new one. */
export function flip(container: HTMLElement, mutate: () => void, skip?: Set<Element>): void {
  if (reduceMotion()) {
    mutate();
    return;
  }
  const kids = [...container.children] as HTMLElement[];
  const before = new Map(kids.map((k) => [k, k.getBoundingClientRect().top]));
  mutate();
  for (const k of [...container.children] as HTMLElement[]) {
    if (skip?.has(k)) continue;
    const old = before.get(k);
    if (old === undefined) continue;
    const dy = old - k.getBoundingClientRect().top;
    if (Math.abs(dy) < 1) continue;
    k.style.transition = 'none';
    k.style.transform = `translateY(${dy}px)`;
    void k.offsetHeight;
    k.style.transition = 'transform 160ms cubic-bezier(.2,.8,.2,1)';
    k.style.transform = '';
    const clear = () => {
      k.style.transition = '';
      k.removeEventListener('transitionend', clear);
    };
    k.addEventListener('transitionend', clear);
  }
}

/** Scrolls `scroller` while the pointer is held near its top or bottom edge. */
export function autoScroll(scroller: HTMLElement): { update(y: number): void; stop(): void } {
  let y = -1;
  let raf = 0;
  const EDGE = 36;
  const tick = () => {
    const box = scroller.getBoundingClientRect();
    let speed = 0;
    if (y >= 0 && y < box.top + EDGE) speed = -Math.ceil(((box.top + EDGE - y) / EDGE) * 12);
    else if (y > box.bottom - EDGE) speed = Math.ceil(((y - (box.bottom - EDGE)) / EDGE) * 12);
    if (speed) scroller.scrollTop += speed;
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return {
    update(next: number) {
      y = next;
    },
    stop() {
      cancelAnimationFrame(raf);
    },
  };
}

export interface Lift {
  /** Follows the pointer. */
  move(ev: PointerEvent): void;
  /** Glides the floating copy onto the placeholder, then ends the drag. */
  settle(): void;
}

/**
 * Lifts `els` (one row, or a section header with its rows): a floating copy follows the pointer
 * and the originals become a dashed placeholder until settle().
 */
export function lift(els: HTMLElement[], e: PointerEvent): Lift {
  const first = els[0].getBoundingClientRect();
  const last = els[els.length - 1].getBoundingClientRect();
  const ghost = document.createElement('div');
  ghost.className = 'drag-ghost';
  Object.assign(ghost.style, {
    left: `${first.left}px`,
    top: `${first.top}px`,
    width: `${first.width}px`,
  });
  for (const el of els) {
    const copy = el.cloneNode(true) as HTMLElement;
    copy.classList.remove('wl-dragging', 'drag-placeholder');
    copy.style.transform = '';
    ghost.append(copy);
  }
  document.body.append(ghost);
  requestAnimationFrame(() => ghost.classList.add('lifted'));
  for (const el of els) el.classList.add('drag-placeholder');
  // A single dashed frame around the whole group.
  const frame = document.createElement('div');
  frame.className = 'drag-frame';
  document.body.append(frame);
  const paintFrame = () => {
    const a = els[0].getBoundingClientRect();
    const b = els[els.length - 1].getBoundingClientRect();
    Object.assign(frame.style, { left: `${a.left + 2}px`, top: `${a.top + 1}px`, width: `${a.width - 4}px`, height: `${b.bottom - a.top - 2}px` });
  };
  paintFrame();
  const startX = e.clientX;
  const startY = e.clientY;
  void last;
  let dx = 0;
  let dy = 0;
  let raf = 0;
  const loop = () => {
    paintFrame();
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return {
    move(ev: PointerEvent) {
      dx = ev.clientX - startX;
      dy = ev.clientY - startY;
      ghost.style.setProperty('--dx', `${dx * 0.15}px`);
      ghost.style.setProperty('--dy', `${dy}px`);
    },
    settle() {
      cancelAnimationFrame(raf);
      const target = els[0].getBoundingClientRect();
      const done = () => {
        ghost.remove();
        frame.remove();
        for (const el of els) el.classList.remove('drag-placeholder');
      };
      if (reduceMotion()) {
        done();
        return;
      }
      ghost.classList.remove('lifted');
      ghost.classList.add('settling');
      ghost.style.setProperty('--dx', `${target.left - first.left}px`);
      ghost.style.setProperty('--dy', `${target.top - first.top}px`);
      frame.remove();
      setTimeout(done, 180);
    },
  };
}
