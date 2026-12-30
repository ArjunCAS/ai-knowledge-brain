import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Library } from '../core/library';
import { Note } from '../core/models';
import { Reading } from '../core/reading';
import { messageFrom, Session } from '../core/session';
import { Explore } from '../notes/explore';

@Component({
  selector: 'app-add',
  imports: [FormsModule, RouterLink],
  templateUrl: './add.html',
  styleUrl: './add.css',
})
export class AddPage {
  private readonly library = inject(Library);
  private readonly session = inject(Session);
  private readonly explore = inject(Explore);
  protected readonly reading = inject(Reading);

  protected readonly text = signal('');
  protected readonly title = signal('');
  protected readonly busy = signal(false);
  protected readonly problem = signal('');
  protected readonly saved = signal<Note | null>(null);
  protected readonly closest = computed(() => {
    const saved = this.saved();
    return saved ? this.library.near(saved.id)[0] : undefined;
  });

  /** One box for both: if it holds nothing but a link, the page behind the link is saved. */
  protected readonly isLink = computed(() => /^https?:\/\/\S+$/i.test(this.text().trim()));

  constructor() {
    inject(DestroyRef).onDestroy(() => this.explore.fresh.set(null));
  }

  protected async save(): Promise<void> {
    const text = this.text().trim();
    if (!text || this.busy()) return;
    this.busy.set(true);
    this.problem.set('');
    this.saved.set(null);
    const title = this.title().trim() || undefined;
    try {
      const note = await this.library.save(
        this.isLink()
          ? { type: 'url', source: text, title }
          : { type: 'note', content: text, title },
      );
      this.session.space.set('private'); // new notes always go there, so show it there
      this.saved.set(note);
      this.explore.fresh.set(note.id);
      this.text.set('');
      this.title.set('');
    } catch (e) {
      this.problem.set(messageFrom(e));
    } finally {
      this.busy.set(false);
    }
  }
}
