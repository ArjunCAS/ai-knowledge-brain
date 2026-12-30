import { Location } from '@angular/common';
import { computed, inject, Injectable, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';

/** The sentence to show when a note opens. `soft` marks a whole passage, so in a lighter colour. */
export interface Mark {
  id: number;
  text: string;
  soft?: boolean;
}

/**
 * Which note is open. That lives in the address (?note=12, on any page), so a note can be
 * shared, survives a refresh, and closes with the browser's Back button.
 */
@Injectable({ providedIn: 'root' })
export class Reading {
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly here = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => ({
        page: this.router.url.split('?')[0],
        note: this.router.parseUrl(this.router.url).queryParamMap.get('note'),
        depth: (history.state?.depth as number) ?? 0,
      })),
    ),
    { initialValue: { page: '', note: null, depth: 0 } },
  );

  readonly page = computed(() => this.here().page);
  readonly noteId = computed(() => this.here().note);
  readonly mark = signal<Mark | null>(null);
  /** Goes with every link to a note. It counts the notes opened since the map was last visible. */
  readonly step = computed(() => ({ depth: this.here().depth + 1 }));

  open(id: number, mark: Mark | null = null): void {
    this.mark.set(mark);
    void this.router.navigate([], { queryParams: { note: id }, state: this.step() });
  }

  /** Go back to the map, as if Back was pressed once for every note opened on the way. */
  close(): void {
    const { note, depth } = this.here();
    if (!note) return;
    if (depth) this.location.historyGo(-depth);
    else void this.router.navigate([], { queryParams: {}, replaceUrl: true }); // came from a link
  }
}
