import type { Chart } from 'klinecharts';

/**
 * Point handles for every drawing picked together (Ctrl+click on the chart or in the object tree).
 * The engine only draws the handles of the one drawing it has selected, so the others are drawn on
 * a see-through layer over the candle pane, following the chart each frame while two or more are
 * picked. Nothing here takes clicks or changes a drawing.
 */
export class GroupMarks {
  private canvas: HTMLCanvasElement;
  private raf = 0;

  constructor(
    private readonly chart: Chart,
    private readonly host: HTMLElement,
    private readonly paneId: string,
    private readonly ids: () => Set<string>,
    private readonly selected: () => string | null,
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'group-marks';
    host.append(this.canvas);
  }

  /** Starts (or stops) following the chart, as the picked set now stands. */
  update(): void {
    if (this.ids().size > 1) {
      if (!this.raf) this.raf = requestAnimationFrame(this.frame);
    } else {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.canvas.hidden = true;
    }
  }

  private frame = (): void => {
    this.raf = 0;
    if (this.ids().size < 2) {
      this.canvas.hidden = true;
      return;
    }
    this.draw();
    this.raf = requestAnimationFrame(this.frame);
  };

  private draw(): void {
    const pane = this.chart.getDom(this.paneId, 'main');
    if (!pane) return;
    const box = pane.getBoundingClientRect();
    const hostBox = this.host.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const c = this.canvas;
    c.hidden = false;
    Object.assign(c.style, { left: `${box.left - hostBox.left}px`, top: `${box.top - hostBox.top}px`, width: `${box.width}px`, height: `${box.height}px` });
    const w = Math.round(box.width * dpr);
    const h = Math.round(box.height * dpr);
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, box.width, box.height);
    const styles = this.chart.getStyles().overlay.point;
    const sel = this.selected();
    for (const id of this.ids()) {
      if (id === sel) continue; // the engine draws this one's handles
      const o = this.chart.getOverlays({ id })[0];
      if (!o || o.visible === false || o.points.length === 0) continue;
      const px = this.chart.convertToPixel(o.points, { paneId: this.paneId }) as Array<{ x?: number; y?: number }>;
      for (const p of px) {
        if (p.x === undefined || p.y === undefined || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
        ctx.beginPath();
        ctx.arc(p.x, p.y, styles.radius ?? 5, 0, Math.PI * 2);
        ctx.fillStyle = styles.color;
        ctx.fill();
        ctx.lineWidth = styles.borderSize ?? 1;
        ctx.strokeStyle = styles.borderColor;
        ctx.stroke();
      }
    }
  }
}
