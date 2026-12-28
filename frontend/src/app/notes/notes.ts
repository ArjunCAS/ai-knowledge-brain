import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Library } from '../core/library';
import { SearchResult } from '../core/models';
import { messageFrom, Session } from '../core/session';
import { Chart } from './chart';

@Component({
  selector: 'app-notes',
  imports: [Chart, FormsModule, RouterLink],
  templateUrl: './notes.html',
  styleUrl: './notes.css',
})
export class NotesPage {
  private readonly router = inject(Router);
  protected readonly library = inject(Library);
  protected readonly session = inject(Session);

  protected readonly query = signal('');
  protected readonly results = signal<SearchResult | null>(null);
  protected readonly searching = signal(false);
  protected readonly problem = signal('');
  protected readonly hovered = signal<number | null>(null);

  /**
   * Typing filters the list right here, by plain text. Only pressing Search asks the server,
   * because a search by meaning costs a call to Gemini.
   */
  protected readonly filtered = computed(() => {
    const words = this.query().toLowerCase().split(/\s+/).filter(Boolean);
    return this.library.notes.value().filter((n) => {
      const text = `${n.title} ${n.summary ?? ''} ${n.tags.join(' ')}`.toLowerCase();
      return words.every((w) => text.includes(w));
    });
  });
  protected readonly hits = computed(() => this.results()?.results.map((r) => r.item_id) ?? []);

  constructor() {
    effect(() => {
      this.session.space();
      untracked(() => this.clear());
    });
  }

  protected async search(): Promise<void> {
    const q = this.query().trim();
    if (q.length < 2 || this.searching()) return;
    this.searching.set(true);
    this.problem.set('');
    try {
      this.results.set(await this.library.search(q));
    } catch (e) {
      this.problem.set(messageFrom(e));
    } finally {
      this.searching.set(false);
    }
  }

  protected edit(text: string): void {
    this.query.set(text);
    this.results.set(null); // the pin belongs to the old words
  }

  protected clear(): void {
    this.edit('');
    this.problem.set('');
  }

  protected open(id: number): void {
    void this.router.navigate(['/notes', id]);
  }
}
