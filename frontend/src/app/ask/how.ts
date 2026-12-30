import { Component, computed, inject, input } from '@angular/core';
import { Library } from '../core/library';
import { Trace } from '../core/models';
import { Reading } from '../core/reading';
import { AskStore, Stage } from './ask-store';

const seconds = (ms: number) => `${(ms / 1000).toFixed(ms < 100 ? 2 : 1)} s`;

/** The steps from every note to the quoted ones. Picking one shows it on the map. */
@Component({
  selector: 'app-how',
  templateUrl: './how.html',
  styleUrl: './how.css',
})
export class HowItGotThere {
  protected readonly store = inject(AskStore);
  private readonly library = inject(Library);
  private readonly reading = inject(Reading);

  readonly trace = input.required<Trace>();
  protected readonly total = computed(() => seconds(this.trace().total_ms));

  protected readonly steps = computed(() => {
    const all = this.library.notes().length;
    const shortlisted = new Set(this.trace().candidates.map((c) => c.item_id)).size;
    const steps: { stage: Stage; notes: number }[] = [
      { stage: 'compared', notes: all },
      { stage: 'shortlisted', notes: shortlisted },
      { stage: 'read', notes: this.store.readIds().size },
      { stage: 'quoted', notes: this.store.cited().size },
    ];
    return steps.map((step) => ({ ...step, width: Math.max(4, (100 * step.notes) / (all || 1)) }));
  });

  protected readonly explanation = computed(() => {
    const t = this.trace();
    switch (this.store.stage()) {
      case 'compared':
        return (
          'The question becomes a list of numbers that stands for its meaning, then it is ' +
          `compared with every note. That took ${seconds(t.embed_ms + t.search_ms)}.`
        );
      case 'shortlisted':
        return 'Two searches vote: one by meaning, one by exact words. Each cell shows its place in both.';
      case 'read': {
        const tokens = t.input_tokens
          ? ` It read ${t.input_tokens} tokens and wrote ${t.output_tokens}.`
          : '';
        return (
          'The AI only sees passages from these notes, never the rest. Its first word came ' +
          `${seconds(t.first_token_ms ?? 0)} later.${tokens}`
        );
      }
      case 'quoted':
        return this.store.cited().size
          ? 'Each part of the answer is matched back to a sentence in a note. Select a part to open the note there.'
          : 'Nothing in these notes answers the question, so nothing is quoted.';
    }
  });

  protected pick(stage: Stage): void {
    this.reading.close(); // the map shows the step, so it has to be visible
    this.store.pickedStage.set(stage);
  }
}
