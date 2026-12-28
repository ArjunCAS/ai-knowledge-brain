import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Library } from '../core/library';
import { messageFrom, Session } from '../core/session';

@Component({
  selector: 'app-add',
  imports: [FormsModule],
  templateUrl: './add.html',
  styleUrl: './add.css',
})
export class AddPage {
  private readonly router = inject(Router);
  private readonly library = inject(Library);
  private readonly session = inject(Session);

  protected readonly text = signal('');
  protected readonly title = signal('');
  protected readonly busy = signal(false);
  protected readonly problem = signal('');

  /** One box for both: if it holds nothing but a link, the page behind the link is saved. */
  protected readonly isLink = computed(() => /^https?:\/\/\S+$/i.test(this.text().trim()));

  protected async save(): Promise<void> {
    const text = this.text().trim();
    if (!text || this.busy()) return;
    this.busy.set(true);
    this.problem.set('');
    const title = this.title().trim() || undefined;
    try {
      const note = await this.library.save(
        this.isLink()
          ? { type: 'url', source: text, title }
          : { type: 'note', content: text, title },
      );
      this.session.space.set('private'); // new notes always go there, so show it there
      await this.router.navigate(['/notes', note.id]);
    } catch (e) {
      this.problem.set(messageFrom(e));
    } finally {
      this.busy.set(false);
    }
  }
}
