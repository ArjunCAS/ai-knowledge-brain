import { DecimalPipe } from '@angular/common';
import { Component, computed, input, model } from '@angular/core';
import { Trace } from '../core/models';

/** The drawer that shows how an answer was made: time, tokens, and every passage considered. */
@Component({
  selector: 'app-how',
  imports: [DecimalPipe],
  templateUrl: './how.html',
  styleUrl: './how.css',
  host: { '[class.open]': 'open()' },
})
export class HowItWasAnswered {
  readonly trace = input.required<Trace>();
  readonly open = model(false);

  /** One row per step, placed on a shared time axis. */
  protected readonly steps = computed(() => {
    const t = this.trace();
    const first = t.first_token_ms ?? 0;
    const rows = [
      { name: 'Turn the question into a vector', ms: t.embed_ms, by: 'model' },
      { name: 'Search the notes', ms: t.search_ms, by: 'us' },
      { name: 'Wait for the first word', ms: first, by: 'model' },
      { name: 'Write the rest', ms: Math.max(0, (t.answer_ms ?? 0) - first), by: 'model' },
    ];
    const total = rows.reduce((sum, r) => sum + r.ms, 0) || 1;
    let at = 0;
    return rows.map((r) => {
      const left = (at / total) * 100;
      const width = (r.ms / total) * 100;
      at += r.ms;
      // The time goes after its bar, or before it, or inside it, wherever there is room.
      const place = left + width < 78 ? 'after' : left > 22 ? 'before' : 'inside';
      return { ...r, left, width, place };
    });
  });

  protected readonly lastRead = computed(() =>
    this.trace().candidates.reduce((last, c, i) => (c.read ? i : last), -1),
  );

  /** Unrelated notes already score about 0.45 with this model, so start the bars there. */
  protected bar(similarity: number | null): number {
    return similarity === null ? 0 : Math.max(2, Math.min(100, ((similarity - 0.45) / 0.4) * 100));
  }
}
