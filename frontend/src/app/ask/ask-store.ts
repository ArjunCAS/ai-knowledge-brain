import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { AskError, askStream } from '../core/ask-stream';
import { Citation, CitedSource, ReadPassage, Space, Trace } from '../core/models';
import { answerSegments, mergeCitations } from '../core/segments';
import { Session } from '../core/session';

/** One question and everything that came back for it. */
export interface Run {
  question: string;
  space: Space;
  status: 'finding' | 'writing' | 'done' | 'stopped' | 'failed';
  text: string;
  citations: Citation[];
  passages: ReadPassage[];
  trace: Trace | null;
  found: boolean;
  problem: string;
}

/** The steps from all notes to the quoted ones. The map can show each of them. */
export type Stage = 'compared' | 'shortlisted' | 'read' | 'quoted';

export interface Quote {
  text: string;
  loose: boolean; // too few words in common with the claim
}

export interface CitedNote {
  number: number;
  quotes: Quote[];
}

const NO_CITATIONS: Citation[] = [];
const NO_PASSAGES: ReadPassage[] = [];

/** The current question and its answer. It outlives the page, so visiting another one loses nothing. */
@Injectable({ providedIn: 'root' })
export class AskStore {
  private readonly session = inject(Session);
  private request?: AbortController;

  readonly draft = signal('');
  readonly run = signal<Run | null>(null);
  /** Earlier questions, newest first. */
  readonly past = signal<Run[]>([]);
  /** The step picked by the reader. Null follows the answer. */
  readonly pickedStage = signal<Stage | null>(null);
  /** The claim being pointed at, as an index into the citations. */
  readonly claim = signal<number | null>(null);

  readonly status = computed(() => this.run()?.status ?? 'idle');
  readonly busy = computed(() => this.status() === 'finding' || this.status() === 'writing');
  readonly citations = computed(() => this.run()?.citations ?? NO_CITATIONS);
  readonly passages = computed(() => this.run()?.passages ?? NO_PASSAGES);
  readonly trace = computed(() => this.run()?.trace ?? null);
  readonly segments = computed(() => answerSegments(this.run()?.text ?? '', this.citations()));

  readonly readIds = computed(() => new Set(this.passages().map((p) => p.item_id)));

  /** Cited notes, numbered in the order the answer uses them, with the sentences it used. */
  readonly cited = computed(() => {
    const notes = new Map<number, CitedNote>();
    for (const source of this.citations().flatMap((c) => c.sources)) {
      const id = this.noteOf(source);
      if (id === null) continue;
      const note = notes.get(id) ?? { number: notes.size + 1, quotes: [] };
      const quote = this.quoteOf(source);
      if (!note.quotes.some((q) => q.text === quote.text)) note.quotes.push(quote);
      note.quotes.sort((a, b) => Number(a.loose) - Number(b.loose)); // the best one goes first
      notes.set(id, note);
    }
    return notes;
  });

  readonly stage = computed<Stage>(
    () =>
      this.pickedStage() ??
      (this.cited().size ? 'quoted' : this.readIds().size ? 'read' : 'compared'),
  );

  constructor() {
    // A new space is a different set of notes, so answers from the old one would mislead.
    effect(() => {
      this.session.space();
      untracked(() => {
        this.clear();
        this.past.set([]);
      });
    });
  }

  /** The note behind a source, or null for a passage that never arrived. */
  noteOf(source: CitedSource): number | null {
    return this.passages().find((p) => p.n === source.n)?.item_id ?? null;
  }

  quoteOf(source: CitedSource): Quote {
    const text = this.passages().find((p) => p.n === source.n)?.text ?? '';
    return {
      text: text.slice(source.quote_start, source.quote_end).trim(),
      loose: source.weak,
    };
  }

  async ask(question: string): Promise<void> {
    this.remember();
    const request = (this.request = new AbortController());
    const space = this.session.space();
    this.draft.set(question);
    this.pickedStage.set(null);
    this.claim.set(null);
    this.run.set({
      question,
      space,
      status: 'finding',
      text: '',
      citations: [],
      passages: [],
      trace: null,
      found: true,
      problem: '',
    });
    try {
      for await (const event of askStream(question, space, request.signal)) {
        if (request.signal.aborted) return;
        switch (event.name) {
          case 'passages':
            this.change(() => ({ passages: event.data.passages }));
            break;
          case 'text':
            this.change((run) => ({ status: 'writing', text: run.text + event.data.text }));
            break;
          case 'cite':
            this.change((run) => ({ citations: mergeCitations(run.citations, event.data) }));
            break;
          case 'trace':
            this.change(() => ({ trace: event.data }));
            break;
          case 'done':
            this.change(() => ({ found: event.data.found, status: 'done' }));
            break;
          case 'problem':
            throw new AskError(event.data.message);
        }
      }
    } catch (e) {
      if (request.signal.aborted) return;
      const problem = e instanceof AskError ? e.message : 'Something went wrong. Ask again.';
      this.change(() => ({ status: 'failed', problem }));
    }
  }

  stop(): void {
    this.request?.abort();
    if (this.run()?.text) this.change(() => ({ status: 'stopped' }));
    else this.run.set(null); // the question stays in the box
  }

  /** Back to an empty page. A finished answer stays available under the earlier questions. */
  clear(): void {
    this.remember();
    this.run.set(null);
    this.draft.set('');
    this.pickedStage.set(null);
    this.claim.set(null);
  }

  /** Show an earlier answer again, without asking the model again. */
  reopen(run: Run): void {
    this.clear();
    this.past.update((past) => past.filter((r) => r !== run));
    this.run.set(run);
    this.draft.set(run.question);
  }

  private change(part: (run: Run) => Partial<Run>): void {
    this.run.update((run) => run && { ...run, ...part(run) });
  }

  private remember(): void {
    this.request?.abort();
    const run = this.run();
    if (run?.status === 'done') this.past.update((past) => [run, ...past].slice(0, 5));
  }
}
