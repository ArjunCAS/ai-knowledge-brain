import { computed, inject, Injectable } from '@angular/core';
import { AskStore } from '../ask/ask-store';
import { Library } from '../core/library';
import { Reading } from '../core/reading';
import { searchWords } from '../core/words';
import { Explore } from '../notes/explore';
import { makeCells, placeNotes, searchRanks, whenAnswered, whenFinding } from './cells';

/** Decides what the map shows, from the page that is open and what is happening on it. */
@Injectable({ providedIn: 'root' })
export class MapView {
  private readonly library = inject(Library);
  private readonly ask = inject(AskStore);
  private readonly explore = inject(Explore);
  private readonly reading = inject(Reading);

  private readonly places = computed(() => placeNotes(this.library.notes(), this.library.points()));
  private readonly ranks = computed(() => searchRanks(this.ask.trace()?.candidates ?? []));
  private readonly draftWords = computed(() => searchWords(this.ask.draft()));

  private readonly pointedAt = computed(() => {
    const claim = this.ask.claim();
    const sources = claim === null ? null : this.ask.citations()[claim]?.sources;
    if (!sources) return null;
    return new Map(sources.map((s) => [this.ask.noteOf(s) ?? 0, this.ask.quoteOf(s)]));
  });

  private readonly appearance = computed(() => {
    switch (this.reading.page()) {
      case '/': {
        if (this.ask.status() !== 'idle') {
          return whenAnswered({
            stage: this.ask.stage(),
            finding: this.ask.status() === 'finding',
            ranks: this.ranks(),
            read: this.ask.readIds(),
            cited: this.ask.cited(),
            pointedAt: this.pointedAt(),
          });
        }
        // Notes that share words with the question light up while it is being typed.
        const words = this.draftWords();
        if (!words.length) return () => ({});
        return whenFinding(this.explore.matching(words), words, []);
      }
      case '/notes': {
        const { words, subject, results, shown } = this.explore;
        if (!words().length && !subject() && !results()) return () => ({});
        const ranking = results()?.map((passage) => passage.item_id) ?? [];
        return whenFinding(new Set(shown().map((note) => note.id)), words(), ranking);
      }
      case '/add': {
        const fresh = this.explore.fresh();
        return (note: { id: number }) => (note.id === fresh ? { size: 4 } : {});
      }
      default:
        return () => ({});
    }
  });

  readonly cells = computed(() =>
    this.library.ready()
      ? makeCells(this.library.notes(), this.places(), this.explore.hovered(), this.appearance())
      : [],
  );
}
