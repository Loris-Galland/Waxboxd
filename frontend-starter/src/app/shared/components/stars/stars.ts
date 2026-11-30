import { Component, computed, input, output } from '@angular/core';

/**
 * Five stars. Read only by default (average of a track). With `editable`, each star is a
 * button: clicking the current value again removes the rating (emits 0).
 */
@Component({
  selector: 'app-stars',
  template: `
    @if (editable()) {
      <span class="stars" role="group" aria-label="Ma note">
        @for (star of stars; track star) {
          <button
            type="button"
            [class.on]="star <= rounded()"
            [disabled]="busy()"
            [attr.aria-pressed]="star === value()"
            [attr.aria-label]="star + (star > 1 ? ' étoiles' : ' étoile')"
            (click)="rate.emit(star === value() ? 0 : star)"
          >★</button>
        }
      </span>
    } @else {
      <span class="stars" role="img" [attr.aria-label]="label()">
        @for (star of stars; track star) {
          <span aria-hidden="true" [class.on]="star <= rounded()">★</span>
        }
      </span>
    }
  `,
  styles: `
    .stars { display: inline-flex; gap: 0.1rem; line-height: 1; }
    .stars span, .stars button { color: color-mix(in srgb, currentColor 25%, transparent); }
    .stars span.on, .stars button.on { color: var(--star); }
    button { padding: 0 0.15rem; font-size: 2rem; line-height: 1; background: none; border: 0; cursor: pointer; }
    button:hover:not(:disabled) { color: var(--star); background: none; }
    button:disabled { background: none; cursor: progress; }
  `,
})
export class StarsComponent {
  readonly value = input(0);
  readonly editable = input(false);
  readonly busy = input(false);
  readonly rate = output<number>();

  protected readonly stars = [1, 2, 3, 4, 5];
  protected readonly rounded = computed(() => Math.round(this.value()));
  protected readonly label = computed(() =>
    this.value() ? `Note de ${String(this.value()).replace('.', ',')} sur 5` : 'Pas encore noté',
  );
}
