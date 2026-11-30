import { Component, input } from '@angular/core';
import { TrumpetComponent } from '../trumpet/trumpet';
import { SleeveComponent } from '../sleeve/sleeve';
import { Track } from '../../models/track.model';

/**
 * Vinyl record that turns while the music plays and stops where it is on pause.
 * The rotation is slow, and disabled when the system asks for less motion (styles.css).
 */
@Component({
  selector: 'app-vinyl',
  imports: [TrumpetComponent, SleeveComponent],
  host: { 'aria-hidden': 'true', '[class.spinning]': 'spinning()' },
  template: `
    <div class="disc">
      <div class="label">
        @if (track(); as t) {
          <app-sleeve [track]="t" />
        } @else {
          <app-trumpet />
        }
      </div>
    </div>
  `,
  styles: `
    /* Clipped to a circle: the corners of the rotating square would widen the page. */
    :host { display: block; aspect-ratio: 1; overflow: hidden; border-radius: 50%; box-shadow: 0 4px 14px #0007; }
    .disc {
      position: relative;
      width: 100%;
      height: 100%;
      border-radius: 50%;
      background:
        conic-gradient(from 20deg, transparent 0 8%, #ffffff17 12%, transparent 18% 55%, #ffffff12 61%, transparent 68%),
        repeating-radial-gradient(circle, #171615 0 2px, #26241f 2px 3px);
      animation: spin 2.4s linear infinite;
      animation-play-state: paused;
    }
    :host(.spinning) .disc { animation-play-state: running; }
    .label {
      position: absolute;
      inset: 22%;
      display: grid;
      place-items: center;
      color: var(--ink);
      background: var(--gold);
      border-radius: 50%;
    }
    .label { overflow: hidden; }
    .label app-trumpet { width: 76%; }
    .label app-sleeve { width: 100%; border-radius: 50%; }
    .label ::ng-deep .credit, .label ::ng-deep small { display: none; }
    /* Trou central du disque. */
    .label::after { content: ''; position: absolute; width: 14%; aspect-ratio: 1; background: #171615; border-radius: 50%; }
    @keyframes spin { to { transform: rotate(360deg); } }
  `,
})
export class VinylComponent {
  readonly spinning = input(false);
  readonly track = input<Track>();
}
