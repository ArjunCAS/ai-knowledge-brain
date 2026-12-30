import { Component, computed, input } from '@angular/core';
import { keepOptionsWhole } from './segments';

/** Text from a note or an answer, where a command option such as "-m" is never split over two lines. */
@Component({
  selector: 'app-text',
  template: `
    @for (piece of pieces(); track $index) {
      <span [class.whole]="piece.whole">{{ piece.text }}</span>
    }
  `,
  styles: `
    .whole {
      white-space: nowrap;
    }
  `,
})
export class PlainText {
  readonly text = input.required<string>();
  protected readonly pieces = computed(() => keepOptionsWhole(this.text()));
}
