import { Component, computed, inject, input } from '@angular/core';
import { PlayerService } from '../../services/player.service';
import { Track } from '../../models/track.model';

/**
 * Play button laid over a sleeve. It appears on hover or keyboard focus, stays visible
 * while its track is playing and on touch screens (see `.art` in styles.css).
 */
@Component({
  selector: 'app-cover-play',
  host: { '[class.active]': 'current()' },
  template: `
    <button
      type="button"
      class="play"
      (click)="player.play(track())"
      [disabled]="player.loadingId() === track().id || disabled()"
      [attr.aria-label]="(playing() ? 'Mettre en pause ' : 'Écouter ') + track().title"
    >{{ playing() ? '❚❚' : '▶' }}</button>
  `,
})
export class CoverPlayComponent {
  readonly track = input.required<Track>();
  readonly disabled = input(false);
  protected readonly player = inject(PlayerService);
  protected readonly current = computed(() => this.player.current()?.id === this.track().id);
  protected readonly playing = computed(() => this.current() && this.player.playing());
}
