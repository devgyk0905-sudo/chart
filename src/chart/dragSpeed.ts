/**
 * Price-axis drag speed (차트 설정 > 스케일), 1 (slowest) to 10 (fastest); 5 is the default.
 * Kept under a scandle. key, so it syncs with the other settings.
 */
const KEY = 'scandle.priceDragSpeed';
export const DEFAULT_DRAG_SPEED = 5;

export function loadDragSpeed(): number {
  try {
    const n = Number(localStorage.getItem(KEY));
    return Number.isInteger(n) && n >= 1 && n <= 10 ? n : DEFAULT_DRAG_SPEED;
  } catch {
    return DEFAULT_DRAG_SPEED;
  }
}

export function saveDragSpeed(n: number): void {
  try {
    if (n === DEFAULT_DRAG_SPEED) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, String(n));
  } catch {
    /* storage unavailable */
  }
}

/** Pixels dragged for the visible price range to grow or shrink by e times: 600 at 5, x2 per 2 steps. */
export function priceDragPx(speed = loadDragSpeed()): number {
  return 600 * 2 ** ((DEFAULT_DRAG_SPEED - speed) / 2);
}
