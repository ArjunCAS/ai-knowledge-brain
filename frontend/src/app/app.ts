import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Icon } from './core/icon';
import { Library } from './core/library';
import { Reading } from './core/reading';
import { messageFrom, Session } from './core/session';
import { Theme } from './core/theme';
import { NoteMap } from './map/map';
import { MapView } from './map/map-view';
import { Explore } from './notes/explore';
import { Reader } from './notes/reader';

/** The frame around every page: the page on the left, the map of all notes on the right. */
@Component({
  selector: 'app-root',
  imports: [FormsModule, Icon, NoteMap, Reader, RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.css',
  host: { '(document:keydown)': 'shortcut($event)' },
})
export class App {
  private readonly router = inject(Router);
  protected readonly session = inject(Session);
  protected readonly library = inject(Library);
  protected readonly reading = inject(Reading);
  protected readonly explore = inject(Explore);
  protected readonly view = inject(MapView);
  protected readonly theme = inject(Theme);

  /** On a small screen an open note covers the page, so nothing under it should take focus. */
  protected readonly small = signal(false);

  protected readonly passcode = signal('');
  protected readonly problem = signal('');
  protected readonly busy = signal(false);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('signInDialog');

  constructor() {
    const query = matchMedia('(max-width: 899px)');
    this.small.set(query.matches);
    query.addEventListener('change', () => this.small.set(query.matches));
  }

  protected openSignIn(): void {
    this.passcode.set('');
    this.problem.set('');
    this.dialog().nativeElement.showModal();
  }

  protected closeSignIn(): void {
    this.dialog().nativeElement.close();
  }

  protected async signIn(): Promise<void> {
    this.busy.set(true);
    this.problem.set('');
    try {
      await this.session.signIn(this.passcode());
      this.closeSignIn();
      this.reading.close();
    } catch (e) {
      this.problem.set(messageFrom(e));
    } finally {
      this.busy.set(false);
    }
  }

  protected async signOut(): Promise<void> {
    await this.session.signOut();
    await this.router.navigateByUrl('/');
  }

  protected show(space: 'private' | 'demo'): void {
    if (this.session.space() === space) return;
    this.reading.close(); // the open note belongs to the other set
    this.session.space.set(space);
  }

  /** "/" goes to the question or search box, as on many sites. */
  protected shortcut(event: KeyboardEvent): void {
    const typing = /INPUT|TEXTAREA/.test(document.activeElement?.tagName ?? '');
    if (event.key !== '/' || typing || document.querySelector('dialog[open]')) return;
    const box = document.querySelector<HTMLElement>('main .box :is(textarea, input)');
    if (!box) return;
    event.preventDefault();
    box.focus();
  }
}
