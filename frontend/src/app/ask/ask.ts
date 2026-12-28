import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Library } from '../core/library';
import { Citation } from '../core/models';
import { Session } from '../core/session';
import { AskStore } from './ask-store';
import { HowItWasAnswered } from './how';

const EXAMPLES = [
  'My container keeps getting killed while it builds on Railway. What should I change?',
  'Why did restarting the servers make the checkout outage worse?',
  "My coffee filter isn't dripping at all. What do I do?",
];
const UNANSWERABLE = 'Which hotel should I book in Coonoor?';

@Component({
  selector: 'app-ask',
  imports: [FormsModule, RouterLink, HowItWasAnswered],
  templateUrl: './ask.html',
  styleUrl: './ask.css',
})
export class AskPage {
  protected readonly store = inject(AskStore);
  protected readonly library = inject(Library);
  protected readonly session = inject(Session);

  protected readonly examples = EXAMPLES;
  protected readonly unanswerable = UNANSWERABLE;
  protected readonly draft = signal('');
  protected readonly showHow = signal(false);
  /** Passage being pointed at, so its claim and its quote stand out together. */
  protected readonly focus = signal<number | null>(null);

  protected readonly noteCount = computed(() =>
    this.library.notes.hasValue() ? this.library.notes.value().length : 0,
  );
  protected readonly summary = computed(() => {
    const trace = this.store.trace();
    if (!trace) return '';
    const notes = new Set(this.store.passages().map((p) => p.item_id)).size;
    return `Read ${notes} of ${this.noteCount()} notes in ${(trace.total_ms / 1000).toFixed(1)} seconds`;
  });

  private readonly proof = viewChild<ElementRef<HTMLElement>>('proof');

  constructor() {
    // A new space is a different set of notes, so an answer from the old one would mislead.
    effect(() => {
      const space = this.session.space();
      untracked(() => {
        if (this.store.status() !== 'idle' && this.store.space() !== space) this.store.clear();
      });
    });
  }

  protected ask(question: string): void {
    const q = question.trim();
    if (q.length < 2) return;
    this.draft.set('');
    this.showHow.set(false);
    void this.store.ask(q);
  }

  protected inkOf(citation: Citation): string {
    const [first, second] = citation.sources.map((s) => `var(--ink-${this.store.inks().get(s.n)})`);
    // Two sources share the claim: one ink on the upper half, the other on the lower.
    return second
      ? `linear-gradient(${first} 50%, ${second} 50%)`
      : `linear-gradient(${first}, ${first})`;
  }

  /** The number shown on a claim matches the number on its source. */
  protected label(n: number): number {
    return [...this.store.inks().keys()].indexOf(n) + 1;
  }

  protected isFocused(citation: Citation): boolean {
    const n = this.focus();
    return n !== null && citation.sources.some((s) => s.n === n);
  }

  protected isWeak(citation: Citation): boolean {
    return citation.sources.every((s) => s.weak);
  }

  protected showSource(citation: Citation): void {
    this.showHow.set(false);
    const n = citation.sources[0].n;
    this.focus.set(n);
    requestAnimationFrame(() =>
      this.proof()
        ?.nativeElement.querySelector(`[data-n="${n}"]`)
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' }),
    );
  }
}
