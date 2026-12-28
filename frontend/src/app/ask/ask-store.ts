import { computed, inject, Injectable, signal } from '@angular/core';
import { AskError, askStream } from '../core/ask-stream';
import { Citation, ReadPassage, Space, Trace } from '../core/models';
import { answerSegments, mergeCitations, quoteSegments } from '../core/segments';
import { Session } from '../core/session';

type Status = 'idle' | 'finding' | 'writing' | 'done' | 'stopped' | 'failed';

export const INKS = 5;

/** The current question and its answer. It outlives the page, so visiting a note loses nothing. */
@Injectable({ providedIn: 'root' })
export class AskStore {
  private readonly session = inject(Session);
  private running?: AbortController;

  readonly question = signal('');
  readonly status = signal<Status>('idle');
  readonly text = signal('');
  readonly citations = signal<Citation[]>([]);
  readonly passages = signal<ReadPassage[]>([]);
  readonly trace = signal<Trace | null>(null);
  readonly found = signal(true);
  readonly problem = signal('');
  /** Which space the answer came from: links must keep working after a switch. */
  readonly space = signal<Space>('demo');

  readonly busy = computed(() => this.status() === 'finding' || this.status() === 'writing');
  readonly segments = computed(() => answerSegments(this.text(), this.citations()));

  /** Passage number to ink, in the order the answer first cites them. */
  readonly inks = computed(() => {
    const inks = new Map<number, number>();
    for (const c of this.citations()) {
      for (const s of c.sources) if (!inks.has(s.n)) inks.set(s.n, inks.size % INKS);
    }
    return inks;
  });

  readonly cited = computed(() =>
    [...this.inks()].flatMap(([n, ink]) => {
      const passage = this.passages().find((p) => p.n === n);
      if (!passage) return [];
      const uses = this.citations().flatMap((c) => c.sources.filter((s) => s.n === n));
      const quotes = uses.map((s): [number, number] => [s.quote_start, s.quote_end]);
      return [
        {
          passage,
          ink,
          weak: uses.every((s) => s.weak),
          parts: quoteSegments(passage.text, quotes),
          quote: passage.text.slice(...(quotes[0] ?? [0, 0])),
        },
      ];
    }),
  );

  /** Read by the model but not cited, one entry per note. */
  readonly unused = computed(() => {
    const cited = new Set(this.cited().map((c) => c.passage.item_id));
    const rest = this.passages().filter((p) => !cited.has(p.item_id));
    return [...new Map(rest.map((p) => [p.item_id, p])).values()];
  });

  async ask(question: string): Promise<void> {
    this.running?.abort();
    const run = (this.running = new AbortController());
    this.question.set(question);
    this.space.set(this.session.space());
    this.text.set('');
    this.citations.set([]);
    this.passages.set([]);
    this.trace.set(null);
    this.found.set(true);
    this.problem.set('');
    this.status.set('finding');
    try {
      for await (const event of askStream(question, this.space(), run.signal)) {
        if (run.signal.aborted) return;
        switch (event.name) {
          case 'passages':
            this.passages.set(event.data.passages);
            break;
          case 'text':
            this.status.set('writing');
            this.text.update((t) => t + event.data.text);
            break;
          case 'cite':
            this.citations.update((all) => mergeCitations(all, event.data));
            break;
          case 'trace':
            this.trace.set(event.data);
            break;
          case 'done':
            this.found.set(event.data.found);
            this.status.set('done');
            break;
          case 'problem':
            throw new AskError(event.data.message);
        }
      }
    } catch (e) {
      if (run.signal.aborted) return;
      this.problem.set(e instanceof AskError ? e.message : 'Something went wrong. Ask again.');
      this.status.set('failed');
    }
  }

  stop(): void {
    this.running?.abort();
    this.status.set(this.text() ? 'stopped' : 'idle');
  }

  clear(): void {
    this.running?.abort();
    this.status.set('idle');
  }
}
