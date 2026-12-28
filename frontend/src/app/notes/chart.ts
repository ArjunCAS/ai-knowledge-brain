import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  model,
  output,
  signal,
} from '@angular/core';
import { ChartData, Point } from '../core/models';
import { Dot, placeLabels } from './label-layout';

const FONT = "'Schibsted Grotesk Variable', sans-serif";
const PAD = { x: 70, y: 48 };

/** Notes as a chart: near each other means alike. A search drops a pin and points at what it found. */
@Component({
  selector: 'app-chart',
  templateUrl: './chart.html',
  styleUrl: './chart.css',
})
export class Chart {
  readonly data = input.required<ChartData>();
  readonly pin = input<Point | null>(null);
  /** Notes the search found, best first. */
  readonly hits = input<number[]>([]);
  readonly hovered = model<number | null>(null);
  readonly openNote = output<number>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly ruler = document.createElement('canvas').getContext('2d');
  protected readonly size = signal({ width: 0, height: 0 });

  constructor() {
    const watcher = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      this.size.set({ width, height });
    });
    afterNextRender(async () => {
      await document.fonts.load(`500 14px ${FONT}`); // labels are measured, so the font must be there
      watcher.observe(this.host.nativeElement);
    });
    inject(DestroyRef).onDestroy(() => watcher.disconnect());
  }

  /** From chart units to pixels, with the pin inside the frame too. */
  private readonly scale = computed(() => {
    const pin = this.pin();
    const all: Point[] = pin ? [...this.data().points, pin] : this.data().points;
    const { width, height } = this.size();
    const xs = all.map((p) => p.x);
    const ys = all.map((p) => p.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    return {
      x: (v: number) => PAD.x + ((v - x0) / (x1 - x0 || 1)) * (width - 2 * PAD.x),
      y: (v: number) => height - PAD.y - ((v - y0) / (y1 - y0 || 1)) * (height - 2 * PAD.y),
    };
  });

  /** The space the pin needs, so that no label ends up under it. */
  private readonly pinBox = computed(() => {
    const t = this.target();
    return t ? [{ x: t.x - 16, y: t.y - 16, width: 32, height: 32 }] : [];
  });

  protected readonly dots = computed(() => {
    if (!this.size().width) return [];
    const { x, y } = this.scale();
    const hits = this.hits().slice(0, 3);
    const dots = this.data().points.map((p) => {
      const rank = hits.indexOf(p.id);
      return { id: p.id, title: p.title, x: x(p.x), y: y(p.y), hit: rank >= 0, rank };
    });
    const boxes = placeLabels(
      dots.map((d): Dot => ({
        id: d.id,
        x: d.x,
        y: d.y,
        width: this.measure(d.title, d.hit) + 8,
        height: d.hit ? 24 : 20,
        priority: d.hit ? 10 - d.rank : 0,
      })),
      this.size(),
      this.pinBox(),
    );
    return dots.map((d) => ({ ...d, label: boxes.get(d.id) ?? null }));
  });

  protected readonly target = computed(() => {
    const pin = this.pin();
    if (!pin || !this.size().width) return null;
    const { x, y } = this.scale();
    return { x: x(pin.x), y: y(pin.y) };
  });

  /** Area names go wherever there is room near the middle of their notes. */
  protected readonly regions = computed(() => {
    const { width, height } = this.size();
    if (!width) return [];
    const { x, y } = this.scale();
    const taken = this.dots().flatMap((d) => [
      { x: d.x - 6, y: d.y - 6, width: 12, height: 12 },
      ...(d.label ? [d.label] : []),
    ]);
    taken.push(...this.pinBox());
    return this.data().regions.flatMap((r) => {
      const w = this.measure(r.label, false, 22) + 12;
      const h = 30;
      for (let ring = 0; ring <= 130; ring += 13) {
        for (let turn = 0; turn < 12; turn++) {
          const angle = (turn * Math.PI) / 6 - Math.PI / 2;
          const box = {
            x: x(r.x) + ring * 1.5 * Math.cos(angle) - w / 2,
            y: y(r.y) + ring * Math.sin(angle) - h / 2,
            width: w,
            height: h,
          };
          const free =
            box.x > 4 &&
            box.y > 4 &&
            box.x + w < width - 4 &&
            box.y + h < height - 4 &&
            !taken.some(
              (t) =>
                t.x < box.x + w &&
                box.x < t.x + t.width &&
                t.y < box.y + h &&
                box.y < t.y + t.height,
            );
          if (free) {
            taken.push(box);
            return [{ label: r.label, x: box.x + w / 2, y: box.y + 22 }];
          }
        }
      }
      return [];
    });
  });

  protected readonly routes = computed(() => {
    const from = this.target();
    if (!from) return [];
    return this.dots()
      .filter((d) => d.hit)
      .map((d) => ({ id: d.id, path: `M${from.x} ${from.y}L${d.x} ${d.y}` }));
  });

  /** The hovered note always gets a label, even when it had to do without one. */
  protected readonly tip = computed(() => {
    const dot = this.dots().find((d) => d.id === this.hovered());
    if (!dot) return null;
    const width = this.measure(dot.title, true) + 16;
    const x = Math.max(4, Math.min(this.size().width - width - 4, dot.x - width / 2));
    const y = dot.y > 44 ? dot.y - 38 : dot.y + 12;
    return { title: dot.title, x, y, width };
  });

  private measure(text: string, bold: boolean, size = bold ? 15 : 14): number {
    if (!this.ruler) return text.length * size * 0.55;
    this.ruler.font = `${bold ? 700 : 500} ${size}px ${FONT}`;
    return this.ruler.measureText(text).width;
  }
}
