import { DatePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import {
  afterNextRender,
  AnimationCallbackEvent,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { AskStore } from '../ask/ask-store';
import { Icon } from '../core/icon';
import { Library } from '../core/library';
import { Note, SUBJECTS } from '../core/models';
import { Reading } from '../core/reading';
import { markSentences } from '../core/segments';
import { messageFrom, Session } from '../core/session';
import { Polygon, spread } from '../map/geometry';
import { NoteMap, reducedMotion } from '../map/map';

const OUTLINE_POINTS = 60;

/** One note in full. Its cell on the map grows into the page, and shrinks back when it closes. */
@Component({
  selector: 'app-reader',
  imports: [DatePipe, Icon, RouterLink],
  templateUrl: './reader.html',
  styleUrl: './reader.css',
  host: {
    '[class]': "'s-' + subject()",
    '(animate.leave)': 'shrink($event)',
    '(document:keydown.escape)': 'escape()',
  },
})
export class Reader {
  private readonly ask = inject(AskStore);
  private readonly title = inject(Title);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly library = inject(Library);
  protected readonly reading = inject(Reading);
  protected readonly session = inject(Session);

  /** From the address, so it can be anything. */
  readonly id = input.required<string>();
  readonly map = input.required<NoteMap>();

  protected readonly note = httpResource<Note>(
    () => `/api/items/${encodeURIComponent(this.id())}?space=${this.session.space()}`,
  );
  /** The list already has everything but the text, so the title is there at once. */
  protected readonly summary = computed(() =>
    this.note.hasValue() ? this.note.value() : this.library.byId().get(Number(this.id())),
  );
  protected readonly subject = computed(() => this.summary()?.subject ?? 'none');
  protected readonly subjectName = computed(() => {
    const subject = this.summary()?.subject;
    return subject ? SUBJECTS[subject] : 'No subject yet';
  });
  protected readonly near = computed(() => this.library.near(Number(this.id())));

  /** The sentence the reader came for, and the others the answer took from this note. */
  protected readonly pieces = computed(() => {
    if (!this.note.hasValue()) return [];
    const mark = this.reading.mark();
    const mine = mark?.id === Number(this.id()) ? mark : null;
    const used =
      this.reading.page() === '/' ? (this.ask.cited().get(Number(this.id()))?.quotes ?? []) : [];
    const quotes = used.map((quote) => quote.text);
    return markSentences(this.note.value().content, mine?.text ?? quotes[0] ?? '', quotes);
  });
  protected readonly soft = computed(() => !!this.reading.mark()?.soft);

  protected readonly problem = signal('');
  protected readonly busy = signal(false);
  private readonly confirm = viewChild<ElementRef<HTMLDialogElement>>('confirm');

  constructor() {
    const opener = document.activeElement;
    afterNextRender(() => this.grow());
    effect(() => {
      this.id();
      untracked(() => this.problem.set(''));
      this.host.nativeElement.scrollTop = 0;
      this.host.nativeElement.querySelector('article')?.focus({ preventScroll: true });
    });
    effect(() => {
      if (!this.note.hasValue()) return;
      this.title.setTitle(`${this.note.value().title} | Knowledge Brain`);
      this.pieces();
      requestAnimationFrame(() => this.showMark());
    });
    inject(DestroyRef).onDestroy(() => {
      if (opener instanceof HTMLElement && opener.isConnected) {
        opener.focus({ preventScroll: true });
      }
    });
  }

  protected askDelete(): void {
    this.problem.set('');
    this.confirm()?.nativeElement.showModal();
  }

  protected keep(): void {
    this.confirm()?.nativeElement.close();
  }

  protected remove(id: number): Promise<void> {
    return this.attempt(async () => {
      await this.library.remove(id);
      this.keep();
      this.reading.close();
    });
  }

  protected finish(id: number): Promise<void> {
    return this.attempt(async () => this.note.set(await this.library.finish(id)));
  }

  protected escape(): void {
    if (!document.querySelector('dialog[open]')) this.reading.close();
  }

  private async attempt(work: () => Promise<unknown>): Promise<void> {
    this.busy.set(true);
    this.problem.set('');
    try {
      await work();
    } catch (e) {
      this.problem.set(messageFrom(e));
    } finally {
      this.busy.set(false);
    }
  }

  /** Bring the marked sentence a little above the middle, clear of the sticky title. */
  private showMark(): void {
    const page = this.host.nativeElement;
    const mark = page.querySelector('mark.main');
    if (!mark) return;
    const y = mark.getBoundingClientRect().top - page.getBoundingClientRect().top + page.scrollTop;
    const top = page.querySelector<HTMLElement>('.top')?.offsetHeight ?? 0;
    page.scrollTop = y - Math.max(top + 90, page.clientHeight * 0.42);
  }

  private grow(): void {
    this.morph('open', 460);
  }

  protected shrink(event: AnimationCallbackEvent): void {
    const animation = this.morph('close', 260);
    if (animation) animation.onfinish = () => event.animationComplete();
    else event.animationComplete();
  }

  /** Animate between the outline of the cell and the whole page. Null when there is nothing to animate. */
  private morph(way: 'open' | 'close', duration: number): Animation | null {
    const page = this.host.nativeElement;
    const cell = this.map().outline(Number(this.id()), OUTLINE_POINTS);
    if (!cell || reducedMotion()) return null;
    const { left, top, width, height } = page.getBoundingClientRect();
    const css = (outline: Polygon) =>
      `polygon(${outline.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(',')})`;
    const small = css(cell.map(([x, y]) => [x - left, y - top]));
    const corners: Polygon = [
      [0, 0],
      [width, 0],
      [width, height],
      [0, height],
    ];
    const full = css(spread(corners, OUTLINE_POINTS));
    return page.animate(
      { clipPath: way === 'open' ? [small, full] : [full, small] },
      { duration, easing: 'cubic-bezier(.3, .9, .3, 1)' },
    );
  }
}
