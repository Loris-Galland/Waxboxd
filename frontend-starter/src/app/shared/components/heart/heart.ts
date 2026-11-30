import { Component, computed, inject, input, output, signal } from '@angular/core';
import { ProfileService } from '../../services/profile.service';
import { Track } from '../../models/track.model';

/** Adds a track to my favourites or removes it. */
@Component({
  selector: 'app-heart',
  template: `
    <button
      type="button"
      [class.on]="on()"
      [disabled]="busy()"
      [attr.aria-pressed]="on()"
      [attr.aria-label]="(on() ? 'Retirer des favoris ' : 'Ajouter aux favoris ') + track().title"
      (click)="toggle()"
    >{{ on() ? '♥' : '♡' }}</button>
  `,
  styles: `
    button { padding: 0.2rem 0.4rem; font-size: 1.5rem; line-height: 1; color: var(--muted); background: none; }
    button:hover:not(:disabled) { color: var(--gold-text); background: none; }
    button.on { color: var(--gold-text); }
    button:disabled { background: none; cursor: progress; }
  `,
})
export class HeartComponent {
  private readonly profiles = inject(ProfileService);
  readonly track = input.required<Track>();
  readonly changed = output<void>();
  protected readonly busy = signal(false);
  protected readonly on = computed(() => this.profiles.favorites().has(this.track().id));

  constructor() {
    this.profiles.loadFavorites();
  }

  protected toggle(): void {
    this.busy.set(true);
    this.profiles.setFavorite(this.track().id, !this.on()).subscribe({
      next: () => {
        this.busy.set(false);
        this.changed.emit();
      },
      error: (error) => {
        console.error('[Heart] Favori non enregistré', error);
        this.busy.set(false);
      },
    });
  }
}
