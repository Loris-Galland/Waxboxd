import { Component, computed, ElementRef, inject, output, signal, viewChild } from '@angular/core';
import { HttpEvent, HttpEventType, HttpResponse } from '@angular/common/http';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { catchError, concatMap, filter, forkJoin, map, Observable, of, tap } from 'rxjs';
import { Track } from '../../../shared/models/track.model';
import { TrackService } from '../../../shared/services/track.service';
import { SocialService } from '../../../shared/services/social.service';
import { StarsComponent } from '../../../shared/components/stars/stars';
import { AUDIO_TYPES, validateAudioFile } from '../../../shared/validators/audio-file';
import { IMAGE_TYPES, validateImageFile } from '../../../shared/validators/image-file';

/** The four states of an upload asked by Mission 6. */
export type UploadStatus = 'idle' | 'uploading' | 'success' | 'error';

/** What happened to one step following the upload: what to say, and what failed. */
interface Outcome {
  message: string;
  warning?: string;
}

/**
 * Import of a new track, with its optional cover, rating and comment. The track is sent
 * first; whatever fails afterwards is reported but never loses the upload.
 */
@Component({
  selector: 'app-upload-form',
  imports: [ReactiveFormsModule, StarsComponent],
  templateUrl: './upload-form.html',
  styleUrl: './upload-form.css',
})
export class UploadFormComponent {
  private readonly service = inject(TrackService);
  private readonly social = inject(SocialService);

  /** The track and everything attached to it have been sent. */
  readonly uploaded = output<void>();

  readonly title = new FormControl('', { nonNullable: true });
  readonly file = signal<File | null>(null);
  readonly coverFile = signal<File | null>(null);
  /** Optional rating (0 = none) and comment posted with the track. */
  readonly newRating = signal(0);
  readonly newComment = new FormControl('', { nonNullable: true });
  /** Searches a cover online when the file has none and no image was chosen. */
  readonly autoCover = new FormControl(true, { nonNullable: true });

  readonly status = signal<UploadStatus>('idle');
  readonly uploading = computed(() => this.status() === 'uploading');
  readonly progress = signal(0);
  readonly fileError = signal('');
  readonly coverError = signal('');
  readonly uploadError = signal('');
  readonly uploadSuccess = signal('');

  protected readonly acceptedTypes = AUDIO_TYPES.join(',');
  protected readonly imageTypes = IMAGE_TYPES.join(',');
  private readonly fileInput = viewChild.required<ElementRef<HTMLInputElement>>('fileInput');
  private readonly coverInput = viewChild.required<ElementRef<HTMLInputElement>>('coverInput');

  choose(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0] ?? null;
    console.debug('[UploadForm] Fichier sélectionné', file?.name);
    this.status.set('idle');
    this.uploadSuccess.set('');
    this.uploadError.set('');
    this.fileError.set(file ? (validateAudioFile(file) ?? '') : '');
    this.file.set(file);
  }

  chooseCover(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0] ?? null;
    this.uploadSuccess.set('');
    this.coverError.set(file ? (validateImageFile(file) ?? '') : '');
    this.coverFile.set(file);
  }

  upload(): void {
    const file = this.file();
    if (!file || this.uploading()) return;

    // Same checks as the backend, before any HTTP call.
    const invalid = validateAudioFile(file);
    if (invalid) {
      this.fileError.set(invalid);
      return;
    }

    // Everything is read now: the fields stay locked until the end.
    const cover = this.coverFile();
    const rating = this.newRating();
    const comment = this.newComment.value.trim();
    const searchOnline = this.autoCover.value;
    // Left empty, the server reads the title from the tags or from "Artist - Title.mp3".
    const title = this.title.value.trim();
    this.setLocked(true);
    this.status.set('uploading');
    this.progress.set(0);
    this.uploadError.set('');
    this.uploadSuccess.set('');

    this.service
      .upload(file, title)
      .pipe(
        tap((event) => this.showProgress(event)),
        filter((event): event is HttpResponse<Track> => event.type === HttpEventType.Response && !!event.body),
        map((event) => event.body!),
        concatMap((track) =>
          forkJoin([this.addCover(track, cover, searchOnline), this.addReview(track.id, rating, comment)]),
        ),
      )
      .subscribe({
        next: ([coverOutcome, reviewWarning]) => this.finish(coverOutcome, reviewWarning),
        error: (error: { error?: { message?: string } }) => {
          console.error('[UploadForm] Envoi impossible', error.error?.message);
          this.status.set('error');
          this.setLocked(false);
          this.uploadError.set(error.error?.message ?? "L'envoi a échoué, réessayez.");
        },
      });
  }

  private showProgress(event: HttpEvent<unknown>): void {
    // event.total can be missing if the browser does not know the body size.
    if (event.type === HttpEventType.UploadProgress && event.total) {
      this.progress.set(Math.round((100 * event.loaded) / event.total));
    }
  }

  /** The chosen image, otherwise a search online when the file has none. */
  private addCover(track: Track, cover: File | null, searchOnline: boolean): Observable<Outcome> {
    const added = `« ${track.title} » a bien été ajoutée`;
    if (cover) {
      return this.service.uploadCover(track.id, cover).pipe(
        map(() => ({ message: `${added} avec son image.` })),
        catchError((error: { error?: { message?: string } }) => {
          console.error('[UploadForm] Envoi de la couverture impossible', error);
          return of({
            message: `${added} à votre bibliothèque.`,
            warning: `L'image n'a pas pu être envoyée (${error.error?.message ?? 'erreur inconnue'}). Vous pouvez réessayer depuis la card.`,
          });
        }),
      );
    }
    if (!track.hasCover && track.artist && searchOnline) {
      return this.service.lookupCover(track.id, track.artist, track.title).pipe(
        map(() => ({ message: `${added}, avec une pochette trouvée en ligne.` })),
        catchError((error: unknown) => {
          console.warn('[UploadForm] Pas de pochette en ligne', error);
          return of({ message: `${added}. Aucune pochette trouvée en ligne.` });
        }),
      );
    }
    return of({
      message:
        track.coverSource === 'id3'
          ? `${added}, avec la pochette trouvée dans ses tags ID3.`
          : `${added} à votre bibliothèque.`,
    });
  }

  /** Posts the rating and the comment. Emits a warning, empty when everything was saved. */
  private addReview(trackId: string, rating: number, comment: string): Observable<string> {
    const saved = (request: Observable<unknown>) =>
      request.pipe(
        map(() => true),
        catchError((error: unknown) => {
          console.error('[UploadForm] Avis non enregistré', error);
          return of(false);
        }),
      );
    return forkJoin({
      rating: rating ? saved(this.social.rate(trackId, rating)) : of(true),
      comment: comment ? saved(this.social.addComment(trackId, comment)) : of(true),
    }).pipe(
      map((result) => {
        // What was not saved stays in the form, so nothing typed is lost.
        if (result.rating) this.newRating.set(0);
        if (result.comment) this.newComment.setValue('');
        if (!result.comment) {
          return "La musique est ajoutée, mais pas ton commentaire. Il reste dans le champ, copie-le pour le reposter sur la page de la musique.";
        }
        return result.rating ? '' : "La musique est ajoutée, mais ta note n'a pas été enregistrée.";
      }),
    );
  }

  private finish(cover: Outcome, reviewWarning: string): void {
    this.status.set('success');
    this.setLocked(false);
    this.uploadSuccess.set(cover.message);
    this.uploadError.set([cover.warning, reviewWarning].filter(Boolean).join(' '));
    this.title.setValue('');
    this.file.set(null);
    this.fileInput().nativeElement.value = '';
    this.coverFile.set(null);
    this.coverInput().nativeElement.value = '';
    this.uploaded.emit();
  }

  private setLocked(locked: boolean): void {
    for (const control of [this.title, this.newComment, this.autoCover]) {
      if (locked) control.disable();
      else control.enable();
    }
  }
}
