import { DEFAULT_SETTINGS, StudioSettings } from './effect-chain';
import { encodeWav, exportFileName, renderWithEffects, tailSeconds, versionTitle } from './export';
import { FakeOfflineContext } from '../testing/fake-audio-context';

const settings = (patch: Partial<StudioSettings>): StudioSettings => ({ ...structuredClone(DEFAULT_SETTINGS), ...patch });

/** Reads the bytes of a Blob (jsdom's Blob has no arrayBuffer() in every version). */
const bytes = (blob: Blob) =>
  new Promise<DataView>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new DataView(reader.result as ArrayBuffer));
    reader.readAsArrayBuffer(blob);
  });

describe('export', () => {
  it("encode un WAV 16 bits valide : en-tête RIFF, canaux entrelacés, valeurs écrêtées", async () => {
    const left = new Float32Array([0, 1, -1, 2]);
    const right = new Float32Array([0.5, -0.5, 0, -3]);
    const blob = encodeWav({ numberOfChannels: 2, sampleRate: 8000, length: 4, getChannelData: (c) => (c ? right : left) });
    const view = await bytes(blob);
    const text = (offset: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => view.getUint8(offset + i)));

    expect(blob.type).toBe('audio/wav');
    expect(blob.size).toBe(44 + 4 * 2 * 2);
    expect([text(0), text(8), text(12), text(36)]).toEqual(['RIFF', 'WAVE', 'fmt ', 'data']);
    expect(view.getUint16(22, true)).toBe(2); // channels
    expect(view.getUint32(24, true)).toBe(8000); // sample rate
    expect(view.getUint16(34, true)).toBe(16); // bits
    // L0 R0 L1 R1…: 0, 0.5, 1, -0.5, -1, 0, then 2 and -3 clipped to the maximum.
    const samples = Array.from({ length: 8 }, (_, i) => view.getInt16(44 + i * 2, true));
    expect(samples).toEqual([0, 16383, 32767, -16384, -32768, 0, 32767, -32768]);
  });

  it('prévoit la queue du delay et de la reverb après la fin du morceau', () => {
    expect(tailSeconds(DEFAULT_SETTINGS)).toBe(0);
    expect(tailSeconds(settings({ reverb: { on: true, size: 3, mix: 0.3 } }))).toBe(3);
    // Feedback 0.5: the echoes fall under -60 dB after about 10 repeats of 0.2 s.
    expect(tailSeconds(settings({ delay: { on: true, time: 0.2, feedback: 0.5, mix: 0.4 } }))).toBeCloseTo(1.99, 2);
    // Never more than 10 s, even with a huge feedback.
    expect(tailSeconds(settings({ delay: { on: true, time: 1.5, feedback: 0.9, mix: 1 } }))).toBe(10);
  });

  it('nomme le fichier avec le titre, sans caractères interdits', () => {
    expect(exportFileName('Get Lucky')).toBe('Get Lucky (studio).wav');
    expect(exportFileName('AC/DC: "Back"?')).toBe('ACDC Back (studio).wav');
    expect(exportFileName('  ')).toBe('musique (studio).wav');
  });

  it('rend la piste dans un OfflineAudioContext avec les réglages du studio et la queue de reverb', async () => {
    const contexts: FakeOfflineContext[] = [];
    const factory = (channels: number, length: number, rate: number) => {
      const context = new FakeOfflineContext(channels, length, rate);
      contexts.push(context);
      return context as unknown as OfflineAudioContext;
    };

    const rendered = await renderWithEffects(
      new ArrayBuffer(8),
      settings({ volume: 0.5, reverb: { on: true, size: 1, mix: 0.3 } }),
      factory,
    );

    // First context only decodes, the second one renders 4 samples + 1 s of tail at 8 kHz.
    const [decoder, renderer] = contexts;
    expect(decoder.decodeAudioData).toHaveBeenCalled();
    expect(renderer.length).toBe(4 + 8000);
    expect(renderer.sources[0].start).toHaveBeenCalled();
    expect(rendered.length).toBe(8004);
    // Settings applied at once (no smoothing in an export).
    const volume = renderer.all('panner')[0].connections[0].node as { gain: { value: number } };
    expect(volume.gain.value).toBe(0.5);
  });
});

describe('versionTitle', () => {
  it('décrit ce qui a été changé', () => {
    expect(versionTitle('Musique 2', settings({ bass: 6, speed: 1.2 }))).toBe('Musique 2 (basses+, accélérée)');
    expect(versionTitle('Musique 2', settings({}))).toBe('Musique 2 (version studio)');
  });
});

describe('vitesse', () => {
  it('une piste accélérée est rendue plus courte', async () => {
    const lengths: number[] = [];
    let rate = 0;
    const factory = (channels: number, length: number, sampleRate: number) => {
      const fake = new FakeOfflineContext(channels, length, sampleRate);
      lengths.push(length);
      const create = fake.createBufferSource.bind(fake);
      fake.createBufferSource = () => {
        const source = create();
        queueMicrotask(() => (rate = source.playbackRate.value));
        return source;
      };
      return fake as unknown as OfflineAudioContext;
    };
    await renderWithEffects(new ArrayBuffer(4), settings({ speed: 1 }), factory);
    await renderWithEffects(new ArrayBuffer(4), settings({ speed: 1.5 }), factory);

    expect(lengths[3]).toBeLessThan(lengths[1]);
    expect(rate).toBe(1.5);
  });
});
