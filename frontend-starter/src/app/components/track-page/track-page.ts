import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe, registerLocaleData } from '@angular/common';
import localeFr from '@angular/common/locales/fr';
import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TrackDetail } from '../../shared/models/track.model';
import { FriendLink, RatingSummary, TrackComment } from '../../shared/models/social.model';
import { TrackService } from '../../shared/services/track.service';
import { PlayerService } from '../../shared/services/player.service';
import { HeartComponent } from '../../shared/components/heart/heart';
import { VinylComponent } from '../../shared/components/vinyl/vinyl';
import { SocialService } from '../../shared/services/social.service';
import { SleeveComponent } from '../../shared/components/sleeve/sleeve';
import { StarsComponent } from '../../shared/components/stars/stars';
import { WaveformComponent } from '../../shared/components/waveform/waveform';
import { formatTime } from '../../shared/utils/time';
import { DownloadButtonComponent } from '../../shared/components/download-button/download-button';

// Needed by the number pipe to write 4,7 instead of 4.7.
registerLocaleData(localeFr);

/**
 * Page of one track: listening, rating, comments, and for its owner
 * the visibility and the friends it is shared with.
 */
@Component({
  imports: [DatePipe, DecimalPipe, ReactiveFormsModule, RouterLink, SleeveComponent, StarsComponent, WaveformComponent, HeartComponent, VinylComponent, DownloadButtonComponent],
  templateUrl: './track-page.html',
  styleUrl: './track-page.css',
})
export class TrackPageComponent {
  private readonly tracks = inject(TrackService);
  private readonly social = inject(SocialService);
  protected readonly player = inject(PlayerService);
  private readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';

  readonly track = signal<TrackDetail | null>(null);
  readonly loading = signal(true);
  readonly error = signal('');
  /** Error of an action (rating, comment, sharing): the page stays usable. */
  readonly actionError = signal('');

  readonly isCurrent = computed(() => this.player.current()?.id === this.id);
  readonly currentTime = computed(() => (this.isCurrent() ? this.player.time() : 0));
  readonly progress = computed(() => {
    const duration = this.track()?.duration ?? 0;
    return duration ? this.currentTime() / duration : 0;
  });

  readonly comments = signal<TrackComment[]>([]);
  readonly comment = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.maxLength(500)],
  });
  readonly sending = signal(false);
  readonly rating = signal(false);
  readonly friends = signal<FriendLink[]>([]);
  readonly saving = signal(false);
  protected readonly formatTime = formatTime;

  constructor() {
    this.load();
  }

  private load(): void {
    this.tracks.get(this.id).subscribe({
      next: (track) => {
        this.track.set(track);
        this.loading.set(false);
        this.loadComments();
        if (track.mine) this.loadFriends();
      },
      error: (error: HttpErrorResponse) => {
        console.error('[TrackPage] Chargement impossible', error);
        this.error.set(
          error.status === 404 ? "Cette musique n'existe pas ou n'est pas partagée avec toi." : 'Impossible de charger la musique.',
        );
        this.loading.set(false);
      },
    });
  }

  private loadComments(): void {
    this.social.comments(this.id).subscribe({
      next: (comments) => this.comments.set(comments),
      error: (error) => this.fail(error, 'Impossible de charger les commentaires.'),
    });
  }

  private loadFriends(): void {
    this.social.friends().subscribe({
      next: (lists) => this.friends.set(lists.friends),
      error: (error) => this.fail(error, "Impossible de charger tes amis."),
    });
  }

  /** Clicking the waveform starts the track if needed, then moves inside it. */
  seek(ratio: number): void {
    const track = this.track();
    if (!track) return;
    if (this.player.current()?.id === track.id) this.player.seek(ratio);
    else this.player.play(track);
  }

  /** 0 removes my rating. */
  rate(value: number): void {
    if (this.rating()) return;
    this.rating.set(true);
    this.actionError.set('');
    const request = value ? this.social.rate(this.id, value) : this.social.unrate(this.id);
    request.subscribe({
      next: (summary: RatingSummary) => {
        this.track.update((t) => t && { ...t, ...summary });
        this.rating.set(false);
      },
      error: (error) => {
        this.rating.set(false);
        this.fail(error, "La note n'a pas été enregistrée.");
      },
    });
  }

  send(): void {
    const text = this.comment.value.trim();
    if (!text || this.comment.invalid || this.sending()) return;
    this.sending.set(true);
    this.actionError.set('');
    this.social.addComment(this.id, text).subscribe({
      next: (created) => {
        this.comments.update((list) => [created, ...list]);
        this.comment.reset();
        this.sending.set(false);
      },
      error: (error) => {
        this.sending.set(false);
        this.fail(error, "Le commentaire n'a pas été envoyé.");
      },
    });
  }

  removeComment(target: TrackComment): void {
    this.social.deleteComment(this.id, target.id).subscribe({
      next: () => this.comments.update((list) => list.filter((c) => c.id !== target.id)),
      error: (error) => this.fail(error, "Le commentaire n'a pas été supprimé."),
    });
  }

  setVisibility(visibility: 'public' | 'private'): void {
    if (this.saving() || this.track()?.visibility === visibility) return;
    this.saving.set(true);
    this.actionError.set('');
    this.social.setVisibility(this.id, visibility).subscribe({
      next: () => {
        this.track.update((t) => t && { ...t, visibility });
        this.saving.set(false);
      },
      error: (error) => {
        this.saving.set(false);
        this.fail(error, "La visibilité n'a pas été changée.");
      },
    });
  }

  toggleShare(friend: FriendLink, event: Event): void {
    const box = event.target as HTMLInputElement;
    const current = this.track()?.sharedWith ?? [];
    const next = box.checked ? [...current, friend.userId] : current.filter((id) => id !== friend.userId);
    this.saving.set(true);
    this.actionError.set('');
    // The server only accepts current friends: ids of former friends are dropped.
    const friendIds = new Set(this.friends().map((f) => f.userId));
    this.social.setShares(this.id, next.filter((id) => friendIds.has(id))).subscribe({
      next: ({ sharedWith }) => {
        this.track.update((t) => t && { ...t, sharedWith });
        this.saving.set(false);
      },
      error: (error) => {
        box.checked = !box.checked;
        this.saving.set(false);
        this.fail(error, "Le partage n'a pas été enregistré.");
      },
    });
  }

  private fail(error: HttpErrorResponse, message: string): void {
    console.error('[TrackPage]', message, error);
    this.actionError.set(error.error?.message ?? message);
  }
}
