import { Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Icon } from '../core/icon';
import { Library } from '../core/library';
import { NoteSummary, SUBJECTS } from '../core/models';
import { Reading } from '../core/reading';
import { Session } from '../core/session';
import { Explore } from './explore';
import { Legend } from './legend';

@Component({
  selector: 'app-notes',
  imports: [FormsModule, Icon, Legend, RouterLink],
  templateUrl: './notes.html',
  styleUrl: './notes.css',
})
export class NotesPage {
  protected readonly library = inject(Library);
  protected readonly explore = inject(Explore);
  protected readonly reading = inject(Reading);
  protected readonly session = inject(Session);

  protected readonly count = computed(() => {
    const { results, words, subject, shown, searching } = this.explore;
    const n = shown().length;
    if (searching()) return 'Searching by meaning';
    if (results()) return `${n} closest in meaning`;
    const about = subject() ? ` in ${SUBJECTS[subject()!]}` : '';
    if (!words().length) return `${n} ${n === 1 ? 'note' : 'notes'}${about}`;
    const found = n ? `${n}${about} with these words.` : `No note${about} has these words.`;
    return `${found} Press Enter to search by meaning.`;
  });

  /** After a search the passage that was found says more than the summary. */
  private readonly passages = computed(
    () => new Map(this.explore.results()?.map((passage) => [passage.item_id, passage.text])),
  );

  protected preview(note: NoteSummary): string {
    if (note.status === 'pending') return 'Saved, but not summarised yet. Open it to finish.';
    return this.passages().get(note.id) ?? note.summary ?? '';
  }

  protected markPassage(note: NoteSummary): void {
    const text = this.passages().get(note.id);
    this.reading.mark.set(text ? { id: note.id, text, soft: true } : null);
  }
}
