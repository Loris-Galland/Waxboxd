import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PlayerService } from '../../services/player.service';
import { VinylComponent } from '../vinyl/vinyl';
import { formatTime } from '../../utils/time';

/** Bar fixed at the bottom of the window, shown once something has been played. */
@Component({
  selector: 'app-player-bar',
  imports: [RouterLink, VinylComponent],
  template: `
    @if (player.error()) {
      <p class="error" role="alert">{{ player.error() }}</p>
    }
    @if (player.current(); as track) {
      <div class="bar" role="region" aria-label="Lecteur">
        <div class="what">
          <app-vinyl [spinning]="player.playing()" [track]="track" />
          <p>
            <a [routerLink]="['/tracks', track.id]">{{ track.title }}</a>
            <small>{{ track.artist || 'Artiste inconnu' }}</small>
          </p>
        </div>
        <div class="controls">
          <button type="button" class="round" (click)="player.toggle()" [attr.aria-label]="player.playing() ? 'Pause' : 'Lecture'">
            {{ player.playing() ? '❚❚' : '▶' }}
          </button>
          <span>{{ formatTime(player.time()) }}</span>
          <input
            type="range"
            min="0"
            max="1000"
            aria-label="Position"
            [value]="player.duration() ? (1000 * player.time()) / player.duration() : 0"
            (input)="seek($event)"
          />
          <span>{{ formatTime(player.duration()) }}</span>
        </div>
        <label class="volume">
          Volume
          <input type="range" min="0" max="100" [value]="player.volume() * 100" (input)="volume($event)" />
        </label>
      </div>
    }
  `,
  styles: `
    :host { position: fixed; right: 0; bottom: 0; left: 0; z-index: 20; }
    .error { margin: 0; padding: 0.5rem 1rem; background: var(--surface-2); }
    .bar {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 2fr) minmax(0, 1fr);
      align-items: center;
      gap: 1.5rem;
      padding: 0.6rem 1.2rem;
      background: var(--side);
      border-top: 1px solid var(--line-color);
    }
    .what { display: flex; align-items: center; gap: 0.8rem; min-width: 0; }
    .what app-vinyl { flex: none; width: 3.6rem; }
    .what p { min-width: 0; margin: 0; }
    .what a, .what small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .what a { text-decoration: none; }
    small, .controls span { color: var(--muted); font-size: 0.8rem; font-variant-numeric: tabular-nums; }
    .controls { display: flex; align-items: center; gap: 0.7rem; }
    .controls input { flex: 1; }
    input[type='range'] { min-width: 0; padding: 0; accent-color: var(--gold); background: none; border: 0; }
    .round { flex: none; width: 2.6rem; height: 2.6rem; padding: 0; border-radius: 50%; }
    .volume { justify-self: end; display: flex; align-items: center; gap: 0.6rem; margin: 0; color: var(--muted); }
    .volume input { width: 7rem; }
    @media (max-width: 760px) {
      .bar { grid-template-columns: 1fr; gap: 0.5rem; }
      .volume { display: none; }
    }
  `,
})
export class PlayerBarComponent {
  protected readonly player = inject(PlayerService);
  protected readonly formatTime = formatTime;

  protected seek(event: Event): void {
    this.player.seek(Number((event.target as HTMLInputElement).value) / 1000);
  }

  protected volume(event: Event): void {
    this.player.setVolume(Number((event.target as HTMLInputElement).value) / 100);
  }
}
