import { Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { debounceTime, distinctUntilChanged, map, Subscription } from 'rxjs';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import {
  ConfirmDialogComponent,
  ConfirmDialogData,
} from '../../shared/components/confirm-dialog/confirm-dialog';
import { Track } from '../../shared/models/track.model';
import { TrackService } from '../../shared/services/track.service';
import { IMAGE_TYPES, validateImageFile } from '../../shared/validators/image-file';
import { FileSizePipe } from '../../shared/pipes/file-size.pipe';
import { AudioFormatPipe } from '../../shared/pipes/audio-format.pipe';
import { PlayerService } from '../../shared/services/player.service';
import { CoverPlayComponent } from '../../shared/components/cover-play/cover-play';
import { SleeveComponent } from '../../shared/components/sleeve/sleeve';
import { UploadFormComponent } from './upload-form/upload-form';
import { RouterLink } from '@angular/router';
import { DownloadButtonComponent } from '../../shared/components/download-button/download-button';

@Component({
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatPaginatorModule,
    DatePipe,
    FileSizePipe,
    AudioFormatPipe,
    SleeveComponent,
    CoverPlayComponent,
    UploadFormComponent,
    DownloadButtonComponent,
  ],
  templateUrl: './tracks-page.html',
  styleUrl: './tracks-page.css',
})
export class TracksPageComponent {
  private readonly service = inject(TrackService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  protected readonly player = inject(PlayerService);
  /** How the tracks are shown, remembered in this browser. */
  readonly view = signal<'list' | 'grid'>(localStorage.getItem('gpc_view') === 'grid' ? 'grid' : 'list');

  readonly tracks = signal<Track[]>([]);
  readonly page = signal(1);
  readonly limit = signal(5);
  readonly pages = signal(1);
  readonly total = signal(0);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly deletingId = signal<string | null>(null);
  readonly search = new FormControl('', { nonNullable: true });
  readonly query = signal('');
  private listRequest?: Subscription;
  readonly imageTypes = IMAGE_TYPES.join(',');
  readonly coverUploadingId = signal<string | null>(null);

  // Web cover search: one small form open at a time, below the card that asked for it.
  readonly lookupId = signal<string | null>(null);
  readonly lookingUpId = signal<string | null>(null);
  readonly lookupForm = new FormGroup({
    artist: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(200)] }),
    title: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(200)] }),
  });

  constructor() {
    this.load();

    // Waits 300 ms after the last key before asking the server, and restarts from page 1.
    this.search.valueChanges
      .pipe(
        map((value) => value.trim()),
        debounceTime(300),
        distinctUntilChanged(),
        takeUntilDestroyed(),
      )
      .subscribe((query) => {
        this.query.set(query);
        this.page.set(1);
        this.load();
      });
  }

  setView(view: 'list' | 'grid'): void {
    this.view.set(view);
    localStorage.setItem('gpc_view', view);
  }

  load(): void {
    this.loading.set(true);
    this.error.set('');
    // Cancels the previous request so an old answer can never overwrite a newer one.
    this.listRequest?.unsubscribe();
    this.listRequest = this.service.list(this.page(), this.limit(), this.query()).subscribe({
      next: (response) => {
        console.debug('[TracksPage] Pistes chargées', response.items.length);
        this.tracks.set(response.items);
        this.pages.set(response.pages);
        this.total.set(response.total);
        this.loading.set(false);
      },
      error: (error: { error?: { message?: string } }) => {
        console.error('[TracksPage] Chargement impossible', error);
        this.error.set(error.error?.message ?? 'Impossible de charger vos musiques');
        this.loading.set(false);
      },
    });
  }

  /** Called by mat-paginator: pageIndex starts at 0, the API page starts at 1. */
  onPage(event: PageEvent): void {
    this.page.set(event.pageIndex + 1);
    this.limit.set(event.pageSize);
    this.load();
  }

  /** A new track is first in the list. */
  showNewest(): void {
    this.page.set(1);
    this.load();
  }

  /** Adds or replaces the cover of an existing track from its card. */
  changeCover(track: Track, event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    const invalid = validateImageFile(file);
    this.error.set(invalid ?? '');
    if (invalid) return;

    this.coverUploadingId.set(track.id);
    this.service.uploadCover(track.id, file).subscribe({
      next: (updated) => {
        this.coverUploadingId.set(null);
        this.replace(updated);
        this.notify(`L'image de « ${track.title} » a été mise à jour.`);
      },
      error: (error: { error?: { message?: string } }) => {
        console.error('[TracksPage] Changement de couverture impossible', error);
        this.coverUploadingId.set(null);
        this.error.set(error.error?.message ?? `Impossible d'envoyer l'image de « ${track.title} ».`);
      },
    });
  }

  /** Opens the search form of a card, prefilled with what the tags or the file name gave. */
  openLookup(track: Track): void {
    this.lookupId.set(this.lookupId() === track.id ? null : track.id);
    this.lookupForm.setValue({ artist: track.artist ?? '', title: track.title });
  }

  /** The backend searches MusicBrainz then Cover Art Archive, and stores the image like an upload. */
  searchCover(track: Track): void {
    if (this.lookupForm.invalid || this.lookingUpId()) return;
    const { artist, title } = this.lookupForm.getRawValue();
    this.lookingUpId.set(track.id);

    this.service.lookupCover(track.id, artist.trim(), title.trim()).subscribe({
      next: (updated) => {
        this.lookingUpId.set(null);
        this.lookupId.set(null);
        this.replace(updated);
        this.notify(`Pochette trouvée pour « ${updated.title} ».`);
      },
      error: (error: { status?: number; error?: { message?: string } }) => {
        console.error('[TracksPage] Recherche de pochette impossible', error.status);
        this.lookingUpId.set(null);
        this.notify(error.error?.message ?? 'La recherche de pochette a échoué, réessayez.', true);
      },
    });
  }

  /** A track came back changed from the server: the list and the player bar follow. */
  private replace(updated: Track): void {
    this.tracks.update((list) => list.map((t) => (t.id === updated.id ? updated : t)));
    this.player.refresh(updated);
  }

  /** Asks for confirmation in a Material dialog, then deletes. */
  remove(track: Track): void {
    if (this.deletingId()) return;
    this.dialog
      .open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
        data: {
          title: 'Supprimer la musique ?',
          message: `« ${track.title} » sera supprimée définitivement de votre bibliothèque.`,
          confirmLabel: 'Supprimer',
        },
      })
      .afterClosed()
      .subscribe((confirmed) => {
        if (confirmed) this.delete(track);
      });
  }

  private delete(track: Track): void {
    // Guard against a second click while the first DELETE is still running.
    if (this.deletingId()) return;
    this.deletingId.set(track.id);

    this.service.remove(track.id).subscribe({
      next: () => {
        console.debug('[TracksPage] Piste supprimée', track.id);
        this.afterRemoval(track);
        this.notify(`« ${track.title} » a été supprimée.`);
      },
      error: (error: { status?: number; error?: { message?: string } }) => {
        console.error('[TracksPage] Suppression impossible', error.status);
        if (error.status === 404) {
          // Already deleted (other tab) or not ours: the backend answers 404 in both cases.
          this.afterRemoval(track);
          this.notify(`« ${track.title} » n'existe plus ou ne vous appartient pas, la liste a été mise à jour.`, true);
          return;
        }
        this.deletingId.set(null);
        this.notify(error.error?.message ?? `Impossible de supprimer « ${track.title} ».`, true);
        // The backend can delete the metadata and still fail on the file: refresh to stay in sync.
        this.load();
      },
    });
  }

  /** Common to a successful DELETE and a 404: the track is gone, the page is refreshed. */
  private afterRemoval(track: Track): void {
    if (this.player.current()?.id === track.id) this.player.stop();
    // Last track of a page other than the first: go back one page instead of showing an empty one.
    if (this.tracks().length === 1 && this.page() > 1) this.page.update((page) => page - 1);
    this.deletingId.set(null);
    this.load();
  }

  private notify(message: string, isError = false): void {
    this.snackBar.open(message, 'OK', {
      duration: isError ? 6000 : 4000,
      panelClass: isError ? 'snack-error' : 'snack-success',
    });
  }
}
