import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Library } from '../core/library';
import { Passage, Subject } from '../core/models';
import { messageFrom, Session } from '../core/session';
import { countHits, searchWords } from '../core/words';

/** Finding notes. The list and the map both show the result. */
@Injectable({ providedIn: 'root' })
export class Explore {
  private readonly library = inject(Library);
  private readonly session = inject(Session);

  /** The note being pointed at, in the list or on the map. */
  readonly hovered = signal<number | null>(null);
  /** The note that was just saved, so the map can show where it went. */
  readonly fresh = signal<number | null>(null);

  readonly query = signal('');
  readonly subject = signal<Subject | null>(null);
  readonly results = signal<Passage[] | null>(null);
  readonly searching = signal(false);
  readonly problem = signal('');

  readonly words = computed(() => searchWords(this.query()));

  /**
   * Typing filters right here, by plain words. Only pressing Enter asks the server,
   * because a search by meaning costs a call to Gemini.
   */
  readonly shown = computed(() => {
    const subject = this.subject();
    const notes = this.library.notes().filter((note) => !subject || note.subject === subject);
    const results = this.results();
    if (results) {
      const rank = new Map(results.map((passage, i) => [passage.item_id, i]));
      return notes
        .filter((note) => rank.has(note.id))
        .sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
    }
    const words = this.words();
    if (!words.length) return notes;
    return notes
      .map((note) => ({ note, hits: countHits(note, words) }))
      .filter(({ hits }) => hits)
      .sort((a, b) => b.hits - a.hits)
      .map(({ note }) => note);
  });

  /** The notes that have at least one of these words. */
  matching(words: string[]): Set<number> {
    const notes = this.library.notes().filter((note) => countHits(note, words));
    return new Set(notes.map((note) => note.id));
  }

  constructor() {
    effect(() => {
      this.session.space();
      untracked(() => this.clear());
    });
  }

  edit(text: string): void {
    this.query.set(text);
    this.results.set(null); // they belong to the old words
    this.problem.set('');
  }

  toggle(subject: Subject): void {
    this.subject.update((current) => (current === subject ? null : subject));
  }

  clear(): void {
    this.edit('');
    this.subject.set(null);
    this.hovered.set(null);
    this.fresh.set(null);
  }

  async search(): Promise<void> {
    const query = this.query().trim();
    if (query.length < 2 || this.searching()) return;
    this.searching.set(true);
    this.problem.set('');
    try {
      const results = await this.library.search(query);
      if (this.query().trim() === query) this.results.set(results);
    } catch (e) {
      this.problem.set(messageFrom(e));
    } finally {
      this.searching.set(false);
    }
  }
}
