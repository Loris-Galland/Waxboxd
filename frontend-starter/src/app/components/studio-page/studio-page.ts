import { Component, computed, DestroyRef, effect, ElementRef, inject, signal, viewChild } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { TrackDetail } from '../../shared/models/track.model';
import { TrackService } from '../../shared/services/track.service';
import { PlayerService } from '../../shared/services/player.service';
import { WaveformComponent } from '../../shared/components/waveform/waveform';
import { StereoMeterComponent } from '../../shared/components/stereo-meter/stereo-meter';
import { SpectrumComponent } from '../../shared/components/spectrum/spectrum';
import { KnobComponent } from '../../shared/components/knob/knob';
import { FaderComponent } from '../../shared/components/fader/fader';
import { FootswitchComponent } from '../../shared/components/footswitch/footswitch';
import { OscilloscopeComponent } from '../../shared/components/oscilloscope/oscilloscope';
import { MoodMotionDirective } from '../../shared/directives/mood-motion';
import { MOOD_LABELS } from '../../shared/audio/mood';
import {
  downloadBlob,
  encodeWav,
  exportFileName,
  OFFLINE_CONTEXT_FACTORY,
  renderWithEffects,
  versionTitle,
} from '../../shared/audio/export';
import { firstValueFrom } from 'rxjs';
import {
  AudioEngineService,
  BASS_MAX_DB,
  DEFAULT_SETTINGS,
  EQ_FREQUENCIES,
  EQ_RANGE_DB,
} from '../../shared/services/audio-engine.service';
import { formatTime } from '../../shared/utils/time';
import { formatDb, formatHz, formatPan, formatPercent, formatSeconds } from '../../shared/utils/format';

/**
 * Studio page of one track: the advanced player.
 * The <audio> element goes through the Web Audio graph of AudioEngineService.
 * Every control of the page (knobs, faders, footswitches) is a Reactive Forms
 * control: any change of the form is sent to the engine.
 */
@Component({
  imports: [
    RouterLink,
    ReactiveFormsModule,
    WaveformComponent,
    StereoMeterComponent,
    SpectrumComponent,
    KnobComponent,
    FaderComponent,
    FootswitchComponent,
    OscilloscopeComponent,
    MoodMotionDirective,
  ],
  // One engine (and one AudioContext) per visit of the page, closed when leaving it.
  providers: [AudioEngineService],
  templateUrl: './studio-page.html',
  styleUrl: './studio-page.css',
})
export class StudioPageComponent {
  private readonly service = inject(TrackService);
  private readonly engine = inject(AudioEngineService);
  private readonly player = viewChild<ElementRef<HTMLAudioElement>>('player');
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly offlineContext = inject(OFFLINE_CONTEXT_FACTORY);

  readonly track = signal<TrackDetail | null>(null);
  readonly audioUrl = signal('');
  /** The downloaded file, kept for the export (rendered again with the effects). */
  private audioBlob?: Blob;
  readonly exportState = signal<'idle' | 'rendering' | 'done' | 'error'>('idle');
  readonly exportName = signal('');
  /** Saving the rendering as a new track of mine. */
  readonly saveState = signal<'idle' | 'saving' | 'error'>('idle');
  readonly saved = signal<{ id: string; title: string } | null>(null);
  readonly saveError = signal('');
  readonly loading = signal(true);
  readonly error = signal('');
  readonly playing = signal(false);
  readonly currentTime = signal(0);
  /** ffmpeg's duration is known before the audio is loaded; the element's one is the fallback. */
  private readonly mediaDuration = signal(0);
  readonly duration = computed(() => this.track()?.duration || this.mediaDuration());
  readonly progress = computed(() => (this.duration() ? this.currentTime() / this.duration() : 0));

  readonly controls = this.fb.group({
    speed: DEFAULT_SETTINGS.speed,
    volume: DEFAULT_SETTINGS.volume,
    pan: DEFAULT_SETTINGS.pan,
    bass: DEFAULT_SETTINGS.bass,
    eq: this.fb.array(DEFAULT_SETTINGS.eq),
    distortion: this.fb.group(DEFAULT_SETTINGS.distortion),
    filter: this.fb.group(DEFAULT_SETTINGS.filter),
    delay: this.fb.group(DEFAULT_SETTINGS.delay),
    reverb: this.fb.group(DEFAULT_SETTINGS.reverb),
  });
  /** The form as a signal: the template (pedals on/off) and the engine follow it. */
  readonly settings = toSignal(this.controls.valueChanges.pipe(map(() => this.controls.getRawValue())), {
    initialValue: this.controls.getRawValue(),
  });

  protected readonly bands = EQ_FREQUENCIES.map((hz) => ({ hz, short: hz >= 1000 ? `${hz / 1000}k` : String(hz) }));
  protected readonly eqRange = EQ_RANGE_DB;
  protected readonly bassMax = BASS_MAX_DB;
  protected readonly formatTime = formatTime;
  protected readonly formatDb = formatDb;
  protected readonly formatHz = formatHz;
  protected readonly formatPan = formatPan;
  protected readonly formatPercent = formatPercent;
  protected readonly formatSeconds = formatSeconds;
  protected readonly formatSpeed = (value: number) => `× ${value.toFixed(2)}`;
  protected readonly proposedTitle = computed(() => versionTitle(this.track()?.title ?? '', this.settings()));
  protected readonly moodLabels = MOOD_LABELS;

  private frame = 0;

  constructor() {
    const id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';
    // The studio has its own player: the bar at the bottom stops to avoid two sounds at once.
    inject(PlayerService).pause();
    this.load(id);

    effect(() => this.engine.update(this.settings()));
    effect(() => this.applySpeed());

    inject(DestroyRef).onDestroy(() => {
      cancelAnimationFrame(this.frame);
      this.engine.destroy();
      const url = this.audioUrl();
      if (url) URL.revokeObjectURL(url);
    });
  }

  load(id: string): void {
    this.service.get(id).subscribe({
      next: (track) => {
        this.track.set(track);
        // The audio is protected by the JWT: fetched as a Blob, then played from an ObjectURL.
        this.service.audio(id).subscribe({
          next: (blob) => {
            this.audioBlob = blob;
            this.audioUrl.set(URL.createObjectURL(blob));
            this.loading.set(false);
          },
          error: (error: HttpErrorResponse) => this.fail(error, "Impossible de charger l'audio de cette musique."),
        });
      },
      error: (error: HttpErrorResponse) =>
        this.fail(
          error,
          error.status === 404
            ? "Cette musique n'existe pas ou n'est pas partagée avec vous."
            : 'Impossible de charger la musique.',
        ),
    });
  }

  toggle(): void {
    const audio = this.player()?.nativeElement;
    if (!audio) return;
    if (audio.paused) void audio.play();
    else audio.pause();
  }

  /** Called by the waveform with a position from 0 to 1. */
  seek(ratio: number): void {
    const audio = this.player()?.nativeElement;
    if (!audio || !this.duration()) return;
    audio.currentTime = ratio * this.duration();
    this.currentTime.set(audio.currentTime);
  }

  /**
   * Downloads the track as a WAV file with the current settings: the whole file goes through
   * the same effect chain in an OfflineAudioContext, much faster than real time.
   */
  async exportWithEffects(): Promise<void> {
    const track = this.track();
    if (!track || !this.audioBlob || this.exportState() === 'rendering') return;
    this.exportState.set('rendering');
    try {
      const wav = await this.render(this.audioBlob);
      const name = exportFileName(track.title);
      downloadBlob(wav, name);
      this.exportName.set(name);
      this.exportState.set('done');
    } catch (error) {
      console.error('[StudioPage] Export impossible', error);
      this.exportState.set('error');
    }
  }

  /** Renders the track with the current settings and adds it to my tracks. */
  async saveVersion(title: string): Promise<void> {
    const track = this.track();
    if (!track || !this.audioBlob || this.saveState() === 'saving') return;
    const name = title.trim() || this.proposedTitle();
    this.saveState.set('saving');
    this.saved.set(null);
    try {
      const version = await firstValueFrom(this.service.saveVersion(track.id, await this.render(this.audioBlob), name));
      this.saved.set(version);
      this.saveState.set('idle');
    } catch (error) {
      console.error('[StudioPage] Version non enregistrée', error);
      this.saveError.set((error as HttpErrorResponse).error?.message ?? "La version n'a pas pu être enregistrée.");
      this.saveState.set('error');
    }
  }

  private async render(audio: Blob): Promise<Blob> {
    return encodeWav(await renderWithEffects(await audio.arrayBuffer(), this.settings(), this.offlineContext));
  }

  /** The <audio> element resets its rate when a file is loaded: set again at that moment. */
  private applySpeed(): void {
    const audio = this.player()?.nativeElement;
    const speed = this.settings().speed;
    if (!audio) return;
    audio.preservesPitch = false;
    audio.defaultPlaybackRate = speed;
    audio.playbackRate = speed;
  }

  /** Puts every band of the equalizer back to 0 dB. */
  flattenEq(): void {
    this.controls.controls.eq.setValue(DEFAULT_SETTINGS.eq);
  }

  protected onPlay(): void {
    const audio = this.player()?.nativeElement;
    if (audio) this.engine.attach(audio);
    this.playing.set(true);
    this.tick();
  }

  protected onPause(): void {
    this.playing.set(false);
    cancelAnimationFrame(this.frame);
    this.syncTime();
  }

  protected onMetadata(): void {
    this.applySpeed();
    const duration = this.player()?.nativeElement.duration;
    if (duration && Number.isFinite(duration)) this.mediaDuration.set(duration);
  }

  /** "timeupdate" only fires about 4 times per second: too jerky for the playhead. */
  private tick(): void {
    this.syncTime();
    this.frame = requestAnimationFrame(() => this.tick());
  }

  private syncTime(): void {
    const audio = this.player()?.nativeElement;
    if (audio) this.currentTime.set(audio.currentTime);
  }

  private fail(error: HttpErrorResponse, message: string): void {
    console.error('[StudioPage] Chargement impossible', error);
    this.error.set(message);
    this.loading.set(false);
  }
}
