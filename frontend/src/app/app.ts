import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { messageFrom, Session } from './core/session';

@Component({
  selector: 'app-root',
  imports: [FormsModule, RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  private readonly router = inject(Router);
  protected readonly session = inject(Session);
  protected readonly passcode = signal('');
  protected readonly problem = signal('');
  protected readonly busy = signal(false);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('signInDialog');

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
}
