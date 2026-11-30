import { Component, computed, input } from '@angular/core';
import { Track } from '../../models/track.model';
import { coverStyle } from './cover-style';

/**
 * Sleeve drawn for a track without any image: its colours and pattern come from its id,
 * so every track keeps its own look.
 */
@Component({
  selector: 'app-cover-art',
  host: { 'aria-hidden': 'true' },
  template: `
    <div [style.background]="style().background" [style.color]="style().color">
      <b>{{ initial() }}</b>
      <small>{{ track().title }}</small>
    </div>
  `,
  styles: `
    :host { display: block; width: 100%; height: 100%; container-type: inline-size; }
    div { display: flex; flex-direction: column; justify-content: space-between; width: 100%; height: 100%; padding: 8cqw; overflow: hidden; }
    b { font-family: var(--font-title); font-size: 44cqw; line-height: 1; }
    small { align-self: flex-end; max-width: 100%; overflow: hidden; font-weight: 700; font-size: 8cqw; text-align: right; text-overflow: ellipsis; white-space: nowrap; }
  `,
})
export class CoverArtComponent {
  readonly track = input.required<Track>();
  protected readonly style = computed(() => coverStyle(this.track().id));
  protected readonly initial = computed(() => this.track().title.trim().charAt(0).toUpperCase());
}
