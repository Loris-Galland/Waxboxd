import { afterNextRender, DestroyRef, Directive, ElementRef, inject, signal } from '@angular/core';
import { AudioEngineService } from '../services/audio-engine.service';
import { Mood, MoodDetector, MoodFeatures } from '../audio/mood';

/**
 * Makes a block of the page move with the music.
 * Every frame it sets two things on its element, without going through Angular's change detection:
 *   data-mood="calm|groove|funk|hard|idle"  chooses the kind of movement (see studio-page.css)
 *   --pulse (0 to 1)                         1 on each attack, the CSS uses it as an amplitude
 * Only the mood itself is a signal, for the badge: it changes every few seconds at most.
 */
@Directive({
  selector: '[appMoodMotion]',
  exportAs: 'moodMotion',
})
export class MoodMotionDirective {
  private readonly engine = inject(AudioEngineService);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly detector = new MoodDetector();
  private frame = 0;

  readonly mood = signal<Mood>('idle');
  /** Last measures, kept for the tests and for tuning. */
  features: MoodFeatures = { energy: 0, brightness: 0, onsetRate: 0 };

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const loop = (now: number) => {
        this.step(now);
        this.frame = requestAnimationFrame(loop);
      };
      this.frame = requestAnimationFrame(loop);
    });
    destroyRef.onDestroy(() => cancelAnimationFrame(this.frame));
  }

  /** One frame of analysis. Public for the tests. */
  step(now: number): void {
    const spectrum = this.engine.spectrum();
    const levels = this.engine.stereoLevels();
    const level = levels ? (levels[0] + levels[1]) / 2 : 0;
    const frame = this.detector.update(spectrum?.data ?? null, spectrum?.sampleRate ?? 44100, level, now);

    this.features = frame.features;
    this.element.style.setProperty('--pulse', frame.pulse.toFixed(3));
    if (frame.mood !== this.mood()) {
      this.element.dataset['mood'] = frame.mood;
      this.mood.set(frame.mood);
    }
  }
}
