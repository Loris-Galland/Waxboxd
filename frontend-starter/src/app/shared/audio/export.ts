import { InjectionToken } from '@angular/core';
import { EffectChain, StudioSettings } from './effect-chain';

export type OfflineContextFactory = (channels: number, length: number, sampleRate: number) => OfflineAudioContext;

export const defaultOfflineContext: OfflineContextFactory = (channels, length, sampleRate) =>
  new OfflineAudioContext(channels, length, sampleRate);

/** Lets the tests replace OfflineAudioContext, which jsdom does not have. */
export const OFFLINE_CONTEXT_FACTORY = new InjectionToken<OfflineContextFactory>('OFFLINE_CONTEXT_FACTORY', {
  providedIn: 'root',
  factory: () => defaultOfflineContext,
});

/** Saves a Blob as a file: a temporary link with the download attribute, clicked then removed. */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  // Revoked a bit later: some browsers start the download asynchronously.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The echoes and the reverb tail keep ringing after the end of the track: never longer than this. */
const MAX_TAIL_SECONDS = 10;

/**
 * How long the effects keep sounding after the last sample.
 * The delay repeats with `feedback` each time: it is inaudible once below 0.001 (-60 dB).
 */
export function tailSeconds(settings: StudioSettings): number {
  let tail = 0;
  if (settings.delay.on && settings.delay.mix > 0) {
    const repeats = settings.delay.feedback > 0 ? Math.log(0.001) / Math.log(settings.delay.feedback) : 1;
    tail = Math.max(tail, settings.delay.time * repeats);
  }
  if (settings.reverb.on && settings.reverb.mix > 0) tail = Math.max(tail, settings.reverb.size);
  return Math.min(MAX_TAIL_SECONDS, tail);
}

/**
 * Renders the whole track through the effect chain, faster than real time,
 * with exactly the settings of the studio page.
 */
export async function renderWithEffects(
  audio: ArrayBuffer,
  settings: StudioSettings,
  createContext: OfflineContextFactory = defaultOfflineContext,
): Promise<AudioBuffer> {
  // A tiny context is enough to decode the file and learn its sample rate and length.
  const decoded = await createContext(2, 1, 44100).decodeAudioData(audio);
  // A faster track is a shorter one.
  const length = Math.ceil(decoded.length / settings.speed) + Math.ceil(tailSeconds(settings) * decoded.sampleRate);
  const context = createContext(2, length, decoded.sampleRate);

  const source = context.createBufferSource();
  source.buffer = decoded;
  source.playbackRate.value = settings.speed;
  const chain = new EffectChain(context);
  chain.apply(settings, true);
  source.connect(chain.input);
  chain.output.connect(context.destination);
  source.start();
  return context.startRendering();
}

/**
 * Encodes an AudioBuffer as a 16-bit PCM WAV file: a 44-byte RIFF header,
 * then the samples of each channel interleaved (L R L R…).
 */
export function encodeWav(buffer: Pick<AudioBuffer, 'numberOfChannels' | 'sampleRate' | 'length' | 'getChannelData'>): Blob {
  const channels = buffer.numberOfChannels;
  const bytesPerSample = 2;
  const dataSize = buffer.length * channels * bytesPerSample;
  const view = new DataView(new ArrayBuffer(44 + dataSize));
  const text = (offset: number, value: string) =>
    [...value].forEach((char, i) => view.setUint8(offset + i, char.charCodeAt(0)));

  text(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true); // size of the fmt chunk
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * channels * bytesPerSample, true); // bytes per second
  view.setUint16(32, channels * bytesPerSample, true); // bytes per frame
  view.setUint16(34, 16, true); // bits per sample
  text(36, 'data');
  view.setUint32(40, dataSize, true);

  const data = Array.from({ length: channels }, (_, c) => buffer.getChannelData(c));
  let offset = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let c = 0; c < channels; c++) {
      // The effects can push the signal above 1: clip it instead of wrapping around.
      const sample = Math.max(-1, Math.min(1, data[c][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += bytesPerSample;
    }
  }
  return new Blob([view.buffer], { type: 'audio/wav' });
}

/** Title proposed for a saved version, from what was changed: "Musique 2 (basses+, accélérée)". */
export function versionTitle(title: string, settings: StudioSettings): string {
  const changes = [
    settings.bass > 0 && 'basses+',
    settings.speed > 1 && 'accélérée',
    settings.speed < 1 && 'ralentie',
    settings.eq.some((gain) => gain !== 0) && 'égalisée',
    settings.distortion.on && 'distorsion',
    settings.filter.on && 'filtre',
    settings.delay.on && 'delay',
    settings.reverb.on && 'reverb',
  ].filter(Boolean);
  return `${title} (${changes.join(', ') || 'version studio'})`.slice(0, 200);
}

/** "Get Lucky" gives "Get Lucky (studio).wav"; characters forbidden in file names are removed. */
export function exportFileName(title: string): string {
  const clean = title.replace(/[\\/:*?"<>|]+/g, '').trim() || 'musique';
  return `${clean} (studio).wav`;
}
