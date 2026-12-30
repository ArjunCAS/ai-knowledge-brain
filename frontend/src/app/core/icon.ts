import { Component, input } from '@angular/core';

/** An icon from public/icons.svg. It is as big as the text around it. */
@Component({
  selector: 'app-icon',
  template: `<svg aria-hidden="true"><use [attr.href]="'icons.svg#' + name()" /></svg>`,
  styles: `
    :host {
      display: contents;
    }
    svg {
      display: block;
      flex: none;
      width: 1em;
      height: 1em;
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  `,
})
export class Icon {
  readonly name = input.required<string>();
}
