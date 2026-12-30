import {
  afterRenderEffect,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChildren,
} from '@angular/core';
import { Icon } from '../core/icon';
import { PlainText } from '../core/plain-text';
import { Cell, LOOSE, Mosaic } from './mosaic';

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Draws the cells. Angular fills in their contents, and Mosaic moves and sizes them. */
@Component({
  selector: 'app-map',
  imports: [Icon, PlainText],
  templateUrl: './map.html',
  styleUrl: './map.css',
})
export class NoteMap {
  readonly cells = input.required<Cell[]>();
  readonly picked = output<number>();
  readonly hovered = output<number | null>();

  protected readonly loose = LOOSE;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly paths = viewChildren<ElementRef<SVGPathElement>>('path');
  private readonly labels = viewChildren<ElementRef<HTMLElement>>('label');
  private readonly mosaic = new Mosaic(reducedMotion());
  private readonly fontReady = signal(false);

  constructor() {
    const watcher = new ResizeObserver(([entry]) => {
      this.mosaic.resize(entry.contentRect.width, entry.contentRect.height);
    });
    watcher.observe(this.host.nativeElement);
    void document.fonts.load("600 16px 'Mona Sans Variable'").finally(() => {
      this.fontReady.set(true); // text is measured, so the font must be there
    });
    afterRenderEffect(() => {
      if (!this.fontReady()) return;
      this.mosaic.update(
        this.cells(),
        this.paths().map((path) => path.nativeElement),
        this.labels().map((label) => label.nativeElement),
      );
    });
    inject(DestroyRef).onDestroy(() => {
      watcher.disconnect();
      this.mosaic.stop();
    });
  }

  /** The outline of a cell in window coordinates, for opening it into its note. */
  outline(id: number, points: number): [number, number][] | null {
    const { left, top } = this.host.nativeElement.getBoundingClientRect();
    return this.mosaic.outline(id, points)?.map(([x, y]) => [x + left, y + top]) ?? null;
  }

  protected point(event: PointerEvent, id: number | null): void {
    if (event.pointerType === 'mouse') this.hovered.emit(id); // a tap opens the note at once
  }
}
