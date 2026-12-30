import { Injectable, signal } from '@angular/core';

/** Light or dark. public/theme.js sets the first value before the page is drawn. */
@Injectable({ providedIn: 'root' })
export class Theme {
  private readonly page = document.documentElement;
  readonly dark = signal(this.page.dataset['theme'] === 'dark');

  toggle(): void {
    this.dark.update((dark) => !dark);
    const theme = this.dark() ? 'dark' : 'light';
    this.page.dataset['theme'] = theme;
    localStorage.setItem('theme', theme);
  }
}
