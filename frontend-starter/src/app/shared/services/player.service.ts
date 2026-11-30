import { effect, inject, Injectable, InjectionToken, signal, untracked } from '@angular/core';
import { Subscription } from 'rxjs';
import { Track } from '../models/track.model';
import { TrackService } from './track.service';
import { AuthService } from './auth.service';

/** Replaced in tests: jsdom cannot play audio. */
export const AUDIO_ELEMENT = new InjectionToken<() => HTMLAudioElement>('audio element', {
  providedIn: 'root',
  factory: () => () => new Audio(),
});

/**
 * The player shown at the bottom of every page: one <audio> element for the whole
 * application, so the music goes on while browsing.
 */
@Injectable({ providedIn: 'root' })
export class PlayerService {
  private readonly tracks = inject(TrackService);
  private readonly auth = inject(AuthService);
  private readonly audio = inject(AUDIO_ELEMENT)();

  readonly current = signal<Track | null>(null);
  readonly playing = signal(false);
  readonly time = signal(0);
  readonly duration = signal(0);
  readonly loadingId = signal<string | null>(null);
  readonly error = signal('');
  readonly volume = signal(0.8);

  private url = '';
  private request?: Subscription;

  constructor() {
    this.audio.volume = this.volume();
    this.audio.addEventListener('play', () => this.playing.set(true));
    this.audio.addEventListener('pause', () => this.playing.set(false));
    this.audio.addEventListener('ended', () => this.playing.set(false));
    this.audio.addEventListener('timeupdate', () => this.time.set(this.audio.currentTime));
    this.audio.addEventListener('loadedmetadata', () => {
      if (Number.isFinite(this.audio.duration)) this.duration.set(this.audio.duration);
    });
    this.audio.addEventListener('error', () => {
      if (this.current()) this.error.set(`Le navigateur n'arrive pas à lire « ${this.current()!.title} ».`);
    });
    // Logging out stops the music.
    effect(() => {
      if (!this.auth.token()) untracked(() => this.stop());
    });
  }

  /** Loads and plays a track, or pauses / resumes it when it is already the current one. */
  play(track: Track): void {
    if (this.current()?.id === track.id) {
      this.toggle();
      return;
    }
    this.request?.unsubscribe();
    this.loadingId.set(track.id);
    this.error.set('');
    this.request = this.tracks.audio(track.id).subscribe({
      next: (blob) => {
        this.release();
        this.url = URL.createObjectURL(blob);
        this.audio.src = this.url;
        this.current.set(track);
        this.time.set(0);
        this.duration.set(track.duration ?? 0);
        this.loadingId.set(null);
        this.start();
      },
      error: (error: { status?: number }) => {
        console.error('[Player] Lecture impossible', error);
        this.loadingId.set(null);
        this.error.set(
          error.status === 404
            ? `« ${track.title} » n'est plus disponible.`
            : `Impossible de récupérer « ${track.title} », réessayez.`,
        );
      },
    });
  }

  /** The track has changed (new cover, for instance): keeps the bar up to date without restarting. */
  refresh(track: Track): void {
    if (this.current()?.id === track.id) this.current.update((current) => ({ ...current!, ...track }));
  }

  toggle(): void {
    if (!this.current()) return;
    if (this.playing()) this.pause();
    else this.start();
  }

  pause(): void {
    if (this.playing()) this.audio.pause();
  }

  /** Position from 0 to 1. */
  seek(ratio: number): void {
    if (!this.duration()) return;
    this.audio.currentTime = ratio * this.duration();
    this.time.set(this.audio.currentTime);
  }

  setVolume(value: number): void {
    this.volume.set(value);
    this.audio.volume = value;
  }

  stop(): void {
    this.request?.unsubscribe();
    this.pause();
    if (this.url) this.audio.removeAttribute('src');
    this.release();
    this.current.set(null);
    this.playing.set(false);
    this.loadingId.set(null);
    this.error.set('');
  }

  private start(): void {
    // The browser may refuse autoplay: the play button of the bar stays available.
    this.audio.play()?.catch((error) => console.warn('[Player] Lecture refusée', error));
  }

  private release(): void {
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = '';
  }
}
