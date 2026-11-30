import { inject, Injectable, InjectionToken } from '@angular/core';
import { DEFAULT_SETTINGS, EffectChain, StudioSettings } from '../audio/effect-chain';

// The settings and the chain live in shared/audio; re-exported for the existing imports.
export * from '../audio/effect-chain';

/** Lets the tests replace the real AudioContext, which jsdom does not have. */
export const AUDIO_CONTEXT_FACTORY = new InjectionToken<() => AudioContext>('AUDIO_CONTEXT_FACTORY', {
  providedIn: 'root',
  factory: () => () => new AudioContext(),
});

/** 2048 samples at 44.1 kHz = about 46 ms of sound, a usual window for a level meter. */
const ANALYSER_SIZE = 2048;

/** Spectrum read by the spectrum component. */
export interface SpectrumFrame {
  /** Level of each frequency bin, from 0 to 255. */
  data: Uint8Array;
  sampleRate: number;
}

/**
 * Web Audio graph of the studio page. Provided by the page itself, so each visit
 * gets its own context, closed when the page is left.
 *
 *   <audio> > EffectChain (EQ, pedals, bass, pan, volume) > speakers
 *                                                      ├> stereo > splitter > meters L / R
 *                                                      └> analyser (spectrum, oscilloscope, mood)
 *
 * Settings can be changed before the first play: they are kept and applied when the graph is built.
 */
@Injectable()
export class AudioEngineService {
  private readonly createContext = inject(AUDIO_CONTEXT_FACTORY);
  private context?: AudioContext;
  private chain?: EffectChain;
  private settings: StudioSettings = structuredClone(DEFAULT_SETTINGS);

  private channels: AnalyserNode[] = [];
  private analyser?: AnalyserNode;
  private readonly samples = new Float32Array(ANALYSER_SIZE);
  private spectrumData = new Uint8Array(0);
  private scopeData = new Float32Array(ANALYSER_SIZE);

  /**
   * Plugs the page's <audio> element into the graph. Called on its "play" event,
   * which always follows a click: a context created without a user gesture would stay silent.
   */
  attach(audio: HTMLAudioElement): void {
    if (!this.context) this.build(audio);
    if (this.context!.state === 'suspended') void this.context!.resume();
  }

  /** Applies all the settings (volume, pan, EQ, pedals). */
  update(settings: StudioSettings): void {
    this.settings = structuredClone(settings);
    this.chain?.apply(this.settings);
  }

  /** Current settings, used by the export to render the same sound. */
  currentSettings(): StudioSettings {
    return structuredClone(this.settings);
  }

  /** RMS level of the left and right channels (0 = silence, 1 = full scale), or null before the first play. */
  stereoLevels(): [number, number] | null {
    if (this.channels.length !== 2) return null;
    return [this.rmsOf(this.channels[0]), this.rmsOf(this.channels[1])];
  }

  /** Current frequency spectrum, or null before the first play. */
  spectrum(): SpectrumFrame | null {
    if (!this.analyser || !this.context) return null;
    this.analyser.getByteFrequencyData(this.spectrumData);
    return { data: this.spectrumData, sampleRate: this.context.sampleRate };
  }

  /** The last ~46 ms of signal (from -1 to 1), drawn by the oscilloscope. Null before the first play. */
  timeDomain(): Float32Array | null {
    if (!this.analyser) return null;
    this.analyser.getFloatTimeDomainData(this.scopeData);
    return this.scopeData;
  }

  destroy(): void {
    void this.context?.close();
    this.context = undefined;
    this.chain = undefined;
    this.channels = [];
    this.analyser = undefined;
  }

  private build(audio: HTMLAudioElement): void {
    const context = (this.context = this.createContext());
    // An element can only be plugged once: createMediaElementSource throws the second time.
    const source = context.createMediaElementSource(audio);
    this.chain = new EffectChain(context);
    source.connect(this.chain.input);
    const output = this.chain.output;
    output.connect(context.destination);

    // A mono file only has one channel: the splitter would leave the right meter at zero.
    // A gain forced to 2 channels "speakers" copies the mono signal to both sides.
    const stereo = context.createGain();
    stereo.channelCount = 2;
    stereo.channelCountMode = 'explicit';
    stereo.channelInterpretation = 'speakers';
    output.connect(stereo);
    const splitter = context.createChannelSplitter(2);
    stereo.connect(splitter);
    this.channels = [0, 1].map((channel) => {
      const analyser = context.createAnalyser();
      analyser.fftSize = ANALYSER_SIZE;
      splitter.connect(analyser, channel);
      return analyser;
    });

    this.analyser = context.createAnalyser();
    this.analyser.fftSize = ANALYSER_SIZE;
    this.analyser.smoothingTimeConstant = 0.75;
    // Default range (-100 to -30 dB) saturates on loud masters: every bar would stick to the top.
    this.analyser.minDecibels = -90;
    this.analyser.maxDecibels = -10;
    output.connect(this.analyser);
    this.spectrumData = new Uint8Array(this.analyser.frequencyBinCount);
    this.scopeData = new Float32Array(this.analyser.fftSize);

    this.chain.apply(this.settings);
  }

  private rmsOf(analyser: AnalyserNode): number {
    analyser.getFloatTimeDomainData(this.samples);
    return rms(this.samples);
  }
}

/** Root mean square: the "average energy" of a signal, closer to what we hear than the peak. */
export function rms(samples: Float32Array): number {
  if (!samples.length) return 0;
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return Math.sqrt(sum / samples.length);
}
