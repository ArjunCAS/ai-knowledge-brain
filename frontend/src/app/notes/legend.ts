import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Library } from '../core/library';
import { Subject, SUBJECTS } from '../core/models';
import { Reading } from '../core/reading';
import { Explore } from './explore';

/** What the colours mean. Picking one shows the notes about it. */
@Component({
  selector: 'app-legend',
  template: `
    <ul aria-label="Subjects">
      @for (subject of subjects(); track subject.key) {
        <li>
          <button
            [class]="'s-' + subject.key"
            [attr.aria-pressed]="explore.subject() === subject.key"
            (click)="pick(subject.key)"
          >
            {{ subject.name }}
          </button>
        </li>
      }
    </ul>
  `,
  styles: `
    ul {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    button {
      display: flex;
      align-items: center;
      gap: 6px;
      border-radius: 9px;
      padding: 5px 11px 5px 8px;
      background: var(--field);
      font-size: 14px;
      font-weight: 550;
    }
    button::before {
      content: '';
      width: 11px;
      height: 11px;
      border-radius: 4px;
      background: var(--c);
    }
    button:hover,
    button[aria-pressed='true'] {
      background: var(--c);
      color: var(--on-colour);
    }
  `,
})
export class Legend {
  private readonly router = inject(Router);
  private readonly library = inject(Library);
  private readonly reading = inject(Reading);
  protected readonly explore = inject(Explore);

  protected readonly subjects = computed(() => {
    const used = new Set(this.library.notes().map((note) => note.subject));
    return Object.entries(SUBJECTS)
      .map(([key, name]) => ({ key: key as Subject, name }))
      .filter(({ key }) => used.has(key));
  });

  protected pick(subject: Subject): void {
    this.explore.toggle(subject);
    if (this.reading.page() !== '/notes') void this.router.navigateByUrl('/notes');
  }
}
