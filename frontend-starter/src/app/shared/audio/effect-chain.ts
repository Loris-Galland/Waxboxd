/** One band per octave, the classic layout of a 10-band graphic equalizer. */
export const EQ_FREQUENCIES = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
export const EQ_RANGE_DB = 12;
/** Under this frequency the bass knob lifts the sound: kick drum, bass guitar, low strings. */
export const BASS_FREQUENCY = 100;
export const BASS_MAX_DB = 12;

export interface StudioSettings {
  /** Playback rate, from 0.5 to 1.5. The pitch follows, like a record played faster. */
  speed: number;
  /** 0 to 1. */
  volume: number;
  /** -1 (left) to 1 (right). */
  pan: number;
  /** Bass boost in dB, from 0 to +12 (low shelf at 100 Hz). */
  bass: number;
  /** Gain of each EQ band in dB, from -12 to +12. */
  eq: number[];
  /** drive and tone from 0 to 1. */
  distortion: { on: boolean; drive: number; tone: number };
  /** Low-pass filter: cutoff in Hz, resonance as the Q factor. */
  filter: { on: boolean; cutoff: number; resonance: number };
  /** time in seconds, feedback and mix from 0 to 1. */
  delay: { on: boolean; time: number; feedback: number; mix: number };
  /** size = length of the reverb tail in seconds, mix from 0 to 1. */
  reverb: { on: boolean; size: number; mix: number };
}

export const DEFAULT_SETTINGS: StudioSettings = {
  speed: 1,
  volume: 0.8,
  pan: 0,
  bass: 0,
  eq: EQ_FREQUENCIES.map(() => 0),
  distortion: { on: false, drive: 0.5, tone: 0.6 },
  filter: { on: false, cutoff: 2000, resonance: 1 },
  delay: { on: false, time: 0.35, feedback: 0.4, mix: 0.35 },
  reverb: { on: false, size: 2, mix: 0.3 },
};

/** Changes are smoothed over ~20 ms: turning a knob or a pedal on never makes a click. */
const SMOOTHING = 0.02;
const MAX_DELAY_SECONDS = 2;

/** An effect with a dry path (untouched sound) and a wet path (through the effect). */
interface Stage {
  dry: GainNode;
  wet: GainNode;
  output: GainNode;
}

/**
 * The studio's effect chain, on any audio context: the live one of the page
 * or an OfflineAudioContext to export the track with its effects.
 *
 *   input > EQ (10 bands) > distortion > filter > delay > reverb > bass > pan > volume (output)
 */
export class EffectChain {
  /** Connect the sound source here. */
  readonly input: AudioNode;
  /** Connect this to the speakers, the analysers or the export. */
  readonly output: GainNode;

  private readonly eq: BiquadFilterNode[];
  private readonly distortion: Stage & { shaper: WaveShaperNode; tone: BiquadFilterNode };
  private readonly filter: Stage & { biquad: BiquadFilterNode };
  private readonly delay: Stage & { node: DelayNode; feedback: GainNode };
  private readonly reverb: Stage & { convolver: ConvolverNode };
  private readonly bass: BiquadFilterNode;
  private readonly panner: StereoPannerNode;
  // The curve and the impulse response are costly: rebuilt only when their knob moves.
  private curveDrive = -1;
  private impulseSize = -1;

  constructor(private readonly context: BaseAudioContext) {
    // Equalizer: a shelf at each end, peaking filters in between.
    this.eq = EQ_FREQUENCIES.map((frequency, i) => {
      const band = context.createBiquadFilter();
      band.type = i === 0 ? 'lowshelf' : i === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
      band.frequency.value = frequency;
      band.Q.value = 1.4; // about one octave wide
      return band;
    });
    this.input = this.eq[0];
    this.eq.slice(1).forEach((band, i) => this.eq[i].connect(band));
    const last = this.eq[this.eq.length - 1];

    // Distortion: the waveshaper clips the signal, a low-pass "tone" tames the harsh highs.
    const shaper = context.createWaveShaper();
    shaper.oversample = '4x';
    const tone = context.createBiquadFilter();
    tone.type = 'lowpass';
    shaper.connect(tone);
    this.distortion = { ...this.stage(last, shaper, tone), shaper, tone };

    const biquad = context.createBiquadFilter();
    biquad.type = 'lowpass';
    this.filter = { ...this.stage(this.distortion.output, biquad, biquad), biquad };

    // Delay: the output of the delay is sent back into it, quieter each time (feedback).
    const node = context.createDelay(MAX_DELAY_SECONDS);
    const feedback = context.createGain();
    node.connect(feedback);
    feedback.connect(node);
    this.delay = { ...this.stage(this.filter.output, node, node), node, feedback };

    const convolver = context.createConvolver();
    this.reverb = { ...this.stage(this.delay.output, convolver, convolver), convolver };

    // Bass boost: a low shelf lifts everything under ~100 Hz in one move, after the effects
    // so the reverb tail and the echoes get the extra bass too.
    this.bass = context.createBiquadFilter();
    this.bass.type = 'lowshelf';
    this.bass.frequency.value = BASS_FREQUENCY;
    this.panner = context.createStereoPanner();
    this.output = context.createGain();
    this.reverb.output.connect(this.bass);
    this.bass.connect(this.panner);
    this.panner.connect(this.output);
  }

  /**
   * Applies all the settings. `immediate` sets the values at once (export):
   * the smoothing is only useful when a knob moves during playback.
   */
  apply(s: StudioSettings, immediate = false): void {
    const set = (param: AudioParam, value: number) =>
      immediate ? (param.value = value) : param.setTargetAtTime(value, this.context.currentTime, SMOOTHING);

    set(this.output.gain, s.volume);
    set(this.panner.pan, s.pan);
    set(this.bass.gain, s.bass);
    this.eq.forEach((band, i) => set(band.gain, s.eq[i] ?? 0));

    // Effects that replace the sound: on = only the wet path, off = only the dry path.
    const toggle = (stage: Stage, on: boolean) => {
      set(stage.dry.gain, on ? 0 : 1);
      set(stage.wet.gain, on ? 1 : 0);
    };

    const d = this.distortion;
    if (s.distortion.drive !== this.curveDrive) {
      d.shaper.curve = distortionCurve(s.distortion.drive);
      this.curveDrive = s.distortion.drive;
    }
    // Tone from 800 Hz (dark) to 12 kHz (bright), on a log scale like the ear.
    set(d.tone.frequency, 800 * 15 ** s.distortion.tone);
    toggle(d, s.distortion.on);

    set(this.filter.biquad.frequency, s.filter.cutoff);
    set(this.filter.biquad.Q, s.filter.resonance);
    toggle(this.filter, s.filter.on);

    // Delay and reverb are added on top of the sound: the dry path always stays at 1.
    set(this.delay.node.delayTime, s.delay.time);
    set(this.delay.feedback.gain, Math.min(s.delay.feedback, 0.9));
    set(this.delay.dry.gain, 1);
    set(this.delay.wet.gain, s.delay.on ? s.delay.mix : 0);

    if (s.reverb.size !== this.impulseSize) {
      this.reverb.convolver.buffer = impulseResponse(this.context, s.reverb.size);
      this.impulseSize = s.reverb.size;
    }
    set(this.reverb.dry.gain, 1);
    set(this.reverb.wet.gain, s.reverb.on ? s.reverb.mix : 0);
  }

  /** input > dry > output, and input > [effect] > wet > output. */
  private stage(input: AudioNode, effectIn: AudioNode, effectOut: AudioNode): Stage {
    const dry = this.context.createGain();
    const wet = this.context.createGain();
    const output = this.context.createGain();
    input.connect(dry);
    dry.connect(output);
    input.connect(effectIn);
    effectOut.connect(wet);
    wet.connect(output);
    return { dry, wet, output };
  }
}

/**
 * Soft clipping curve of the waveshaper: x is pushed by k then rounded off near ±1.
 * drive 0 leaves the sound almost clean, drive 1 gives a strong overdrive.
 */
export function distortionCurve(drive: number, size = 1024): Float32Array<ArrayBuffer> {
  const k = drive * 100;
  const curve = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const x = (i * 2) / (size - 1) - 1;
    curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return curve;
}

/**
 * Artificial reverb: a stereo burst of noise that fades out over `seconds`.
 * Convolving the sound with it sounds like a room whose size grows with the tail.
 */
export function impulseResponse(context: BaseAudioContext, seconds: number): AudioBuffer {
  const length = Math.max(1, Math.round(context.sampleRate * seconds));
  const buffer = context.createBuffer(2, length, context.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
    }
  }
  return buffer;
}
