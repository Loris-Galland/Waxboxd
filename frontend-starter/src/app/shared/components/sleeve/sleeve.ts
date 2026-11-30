import { Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { Subscription } from 'rxjs';
import { Track } from '../../models/track.model';
import { TrackService } from '../../services/track.service';
import { CoverArtComponent } from '../cover-art/cover-art';

/**
 * Square record sleeve of a track. The cover is protected by the JWT, so it is fetched
 * as a Blob. Without a cover, a sleeve of its own is drawn.
 */
@Component({
  selector: 'app-sleeve',
  imports: [CoverArtComponent],
  host: { class: 'sleeve' },
  template: `
    @if (url(); as src) {
      <img [src]="src" [alt]="'Pochette de ' + track().title" />
      @if (track().coverSource === 'web') {
        <a class="credit" href="https://coverartarchive.org" target="_blank" rel="noopener noreferrer">
          Cover Art Archive
        </a>
      }
    } @else {
      <app-cover-art [track]="track()" />
    }
  `,
})
export class SleeveComponent {
  readonly track = input.required<Track>();
  protected readonly url = signal('');
  private readonly service = inject(TrackService);
  private request?: Subscription;
  /** Id and cover version of the image on screen. */
  private loaded = '';

  constructor() {
    effect(() => {
      const { id, hasCover, coverVersion } = this.track();
      untracked(() => this.load(id, hasCover ? `${id}:${coverVersion ?? 0}` : ''));
    });
    inject(DestroyRef).onDestroy(() => this.clear());
  }

  private load(id: string, key: string): void {
    // A new rating replaces the track object: no need to download the same image again.
    if (key === this.loaded) return;
    this.clear();
    if (!key) return;
    this.loaded = key;
    this.request = this.service.cover(id).subscribe({
      next: (blob) => this.url.set(URL.createObjectURL(blob)),
      error: (error) => {
        // Tried again at the next change of the track.
        this.loaded = '';
        console.error('[Sleeve] Couverture indisponible', id, error);
      },
    });
  }

  private clear(): void {
    this.request?.unsubscribe();
    this.loaded = '';
    const url = this.url();
    if (url) URL.revokeObjectURL(url);
    this.url.set('');
  }
}
