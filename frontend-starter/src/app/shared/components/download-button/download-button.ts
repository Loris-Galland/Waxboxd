import { Component, inject, input, signal } from '@angular/core';
import { Track } from '../../models/track.model';
import { TrackService } from '../../services/track.service';
import { downloadBlob } from '../../audio/export';

/** Saves the original file of a track on the computer, under the name it was sent with. */
@Component({
  selector: 'app-download-button',
  template: `
    <button
      type="button"
      class="ghost"
      (click)="download()"
      [disabled]="state() === 'loading'"
      [attr.aria-label]="'Télécharger ' + track().title"
    >
      {{ state() === 'loading' ? 'Téléchargement…' : state() === 'error' ? 'Échec, réessayer' : 'Télécharger' }}
    </button>
  `,
  styles: `
    :host { display: contents; }
    button { white-space: nowrap; }
  `,
})
export class DownloadButtonComponent {
  readonly track = input.required<Track>();
  protected readonly state = signal<'idle' | 'loading' | 'error'>('idle');
  private readonly service = inject(TrackService);

  download(): void {
    if (this.state() === 'loading') return;
    const { id, originalName } = this.track();
    this.state.set('loading');
    this.service.audio(id).subscribe({
      next: (blob) => {
        downloadBlob(blob, originalName);
        this.state.set('idle');
      },
      error: (error) => {
        console.error('[DownloadButton] Téléchargement impossible', id, error);
        this.state.set('error');
      },
    });
  }
}
