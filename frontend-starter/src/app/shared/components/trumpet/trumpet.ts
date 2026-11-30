import { Component } from '@angular/core';

/** Line drawing of a trumpet, in the current text colour. Decorative only. */
@Component({
  selector: 'app-trumpet',
  host: { 'aria-hidden': 'true' },
  template: `
    <svg viewBox="0 0 128 64" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
      <!-- mouthpiece and lead pipe -->
      <path d="M4 22 L4 34 L10 30 L10 26 Z" fill="currentColor" stroke-width="2" />
      <path d="M10 28 H92" stroke-width="3.5" />
      <!-- bell -->
      <path d="M90 28 C104 28 112 20 122 8 L122 52 C112 40 104 32 90 31 Z" fill="currentColor" stroke-width="2" />
      <!-- tuning slide -->
      <path d="M88 28 C96 28 96 46 86 46 H30 C20 46 20 28 30 28" stroke-width="3" />
      <!-- valves -->
      <path d="M46 16 V52 M58 16 V52 M70 16 V52" stroke-width="6" />
      <path d="M46 10 V16 M58 10 V16 M70 10 V16" stroke-width="2" />
      <path d="M42 9 H50 M54 9 H62 M66 9 H74" stroke-width="3" />
    </svg>
  `,
  styles: `
    :host { display: inline-block; width: 2.5em; line-height: 0; }
    svg { width: 100%; height: auto; }
  `,
})
export class TrumpetComponent {}
