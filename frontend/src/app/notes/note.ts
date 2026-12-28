import { DatePipe } from '@angular/common';
import { httpResource } from '@angular/common/http';
import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { Library } from '../core/library';
import { Note } from '../core/models';
import { quoteSegments } from '../core/segments';
import { messageFrom, Session } from '../core/session';

@Component({
  selector: 'app-note',
  imports: [DatePipe, RouterLink],
  templateUrl: './note.html',
  styleUrl: './note.css',
})
export class NotePage {
  private readonly router = inject(Router);
  private readonly library = inject(Library);
  private readonly title = inject(Title);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly session = inject(Session);

  /** From the URL: /notes/:id */
  readonly id = input.required<string>();

  protected readonly note = httpResource<Note>(
    () => `/api/items/${encodeURIComponent(this.id())}?space=${this.session.space()}`,
  );
  protected readonly problem = signal('');
  protected readonly busy = signal(false);
  private readonly confirm = viewChild<ElementRef<HTMLDialogElement>>('confirm');

  /** Coming from an answer or a search, the page opens at the sentence that was used. */
  private readonly quote: string = history.state?.quote ?? '';

  protected readonly parts = computed(() => {
    if (!this.note.hasValue()) return [];
    const { content } = this.note.value();
    const at = this.quote ? content.indexOf(this.quote) : -1;
    return quoteSegments(content, at < 0 ? [] : [[at, at + this.quote.length]]);
  });

  constructor() {
    effect(() => {
      if (!this.note.hasValue()) return;
      this.title.setTitle(`${this.note.value().title} | Knowledge Brain`);
      requestAnimationFrame(() =>
        this.host.nativeElement.querySelector('mark')?.scrollIntoView({ block: 'center' }),
      );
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
      await this.router.navigateByUrl('/notes');
    });
  }

  protected finish(id: number): Promise<void> {
    return this.attempt(async () => this.note.set(await this.library.finish(id)));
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
}
