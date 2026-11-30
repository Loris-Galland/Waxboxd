import { meterRatio } from '../utils/meter';

/** The four moods of the studio, plus "idle" when nothing plays. */
export type Mood = 'idle' | 'calm' | 'groove' | 'funk' | 'hard';

export const MOOD_LABELS: Record<Mood, string> = {
  idle: 'En pause',
  calm: 'Calme',
  groove: 'Groove',
  funk: 'Funk',
  hard: 'Hard',
};

/** What the detector measures, averaged over the last seconds. */
export interface MoodFeatures {
  /** Loudness on the meter scale, from 0 (-48 dB) to 1 (0 dB). */
  energy: number;
  /** Spectral centroid ("how bright the sound is") from 0 (dull) to 1 (very bright, distorted). */
  brightness: number;
  /** Attacks per second: notes, drum hits, strums. */
  onsetRate: number;
}

/**
 * Rules of thumb, tuned on the test tracks of the project:
 * quiet = calm (lofi coffee-time ~0.55), loud and very bright = hard (distortion, song2 ~0.97),
 * many attacks = funk (Get Lucky ~3.4 per second), the rest grooves.
 */
export function classifyMood({ energy, brightness, onsetRate }: MoodFeatures): Mood {
  if (energy < 0.2) return 'idle';
  if (energy < 0.6) return 'calm';
  if (energy >= 0.7 && brightness > 0.85) return 'hard';
  if (onsetRate >= 3) return 'funk';
  return 'groove';
}

/** Spectral centroid in Hz: the "center of gravity" of the spectrum. */
export function spectralCentroid(data: Uint8Array, sampleRate: number): number {
  const hzPerBin = sampleRate / 2 / data.length;
  let weighted = 0;
  let total = 0;
  for (let i = 0; i < data.length; i++) {
    weighted += i * hzPerBin * data[i];
    total += data[i];
  }
  return total ? weighted / total : 0;
}

/** Below 5 kHz: kick, snare, bass and guitar attacks live there, the cymbal hiss does not count. */
const FLUX_MAX_HZ = 5000;
/** Two attacks closer than this are the same hit. */
const MIN_ONSET_GAP_MS = 150;
const ONSET_WINDOW_MS = 4000;
/** Averaging time of the features: the mood follows the song, not each note. */
const SMOOTHING_MS = 1500;
/** The mood shown is the one that won most of the frames of this window (no flickering at a boundary). */
const VOTE_MS = 2500;
const VOTE_SHARE = 0.6;
/** The beat pulse fades out in about this time. */
const PULSE_DECAY_MS = 180;

export interface MoodFrame {
  mood: Mood;
  /** 1 right on an attack, then fades to 0: drives the movements on the page. */
  pulse: number;
  features: MoodFeatures;
}

/**
 * Real-time mood detector, fed 60 times per second with the spectrum and the level.
 * Onsets come from the spectral flux: how much the spectrum grew since the previous frame.
 */
export class MoodDetector {
  private previous?: Uint8Array;
  private readonly fluxHistory: number[] = [];
  private onsets: number[] = [];
  private lastTime: number | null = null;
  private features: MoodFeatures = { energy: 0, brightness: 0, onsetRate: 0 };
  private mood: Mood = 'idle';
  private votes: { time: number; mood: Mood }[] = [];
  private pulse = 0;

  update(spectrum: Uint8Array | null, sampleRate: number, level: number, now: number): MoodFrame {
    const elapsed = this.lastTime === null ? 0 : Math.max(0, now - this.lastTime);
    this.lastTime = now;
    const beat = spectrum ? this.detectOnset(spectrum, sampleRate, now) : false;
    this.onsets = this.onsets.filter((t) => now - t <= ONSET_WINDOW_MS);

    const brightness = spectrum ? Math.min(1, Math.max(0, (spectralCentroid(spectrum, sampleRate) - 800) / 4000)) : 0;
    const target: MoodFeatures = {
      energy: meterRatio(level),
      brightness,
      onsetRate: this.onsets.length / (ONSET_WINDOW_MS / 1000),
    };
    // Exponential moving average: about the last 1.5 s count. When the music starts,
    // the averages jump straight to the real values instead of climbing from silence.
    const starting = this.features.energy < 0.2 && target.energy >= 0.2;
    const k = elapsed && !starting ? 1 - Math.exp(-elapsed / SMOOTHING_MS) : 1;
    this.features = {
      energy: this.features.energy + (target.energy - this.features.energy) * k,
      brightness: this.features.brightness + (target.brightness - this.features.brightness) * k,
      onsetRate: target.onsetRate,
    };

    this.pulse = beat ? 1 : this.pulse * Math.exp(-elapsed / PULSE_DECAY_MS);
    this.updateMood(classifyMood(this.features), now);
    return { mood: this.mood, pulse: this.pulse, features: { ...this.features } };
  }

  private detectOnset(spectrum: Uint8Array, sampleRate: number, now: number): boolean {
    const bins = Math.min(spectrum.length, Math.ceil(FLUX_MAX_HZ / (sampleRate / 2 / spectrum.length)));
    let flux = 0;
    if (this.previous) {
      for (let i = 0; i < bins; i++) flux += Math.max(0, spectrum[i] - this.previous[i]);
      flux /= bins * 255;
    }
    this.previous = Uint8Array.from(spectrum);

    // Adaptive threshold: an attack stands out from the average flux of the last second.
    const average = this.fluxHistory.length
      ? this.fluxHistory.reduce((sum, value) => sum + value, 0) / this.fluxHistory.length
      : 0;
    this.fluxHistory.push(flux);
    if (this.fluxHistory.length > 60) this.fluxHistory.shift();

    const last = this.onsets[this.onsets.length - 1] ?? -Infinity;
    if (flux > average * 1.5 + 0.008 && now - last >= MIN_ONSET_GAP_MS) {
      this.onsets.push(now);
      return true;
    }
    return false;
  }

  /**
   * Starting or stopping the music shows at once. Between two moods, the new one
   * must win at least 60% of the frames of the last 2.5 s.
   */
  private updateMood(next: Mood, now: number): void {
    this.votes.push({ time: now, mood: next });
    this.votes = this.votes.filter((vote) => now - vote.time <= VOTE_MS);
    if (next === 'idle' || this.mood === 'idle') {
      this.mood = next;
      return;
    }
    const count = this.votes.filter((vote) => vote.mood === next).length;
    if (count / this.votes.length >= VOTE_SHARE) this.mood = next;
  }
}
