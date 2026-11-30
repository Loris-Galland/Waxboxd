import { classifyMood, MoodDetector, spectralCentroid } from './mood';

describe('classifyMood', () => {
  // Values measured on the test tracks of the project.
  it('reconnaît les ambiances des morceaux de test', () => {
    expect(classifyMood({ energy: 0.58, brightness: 0, onsetRate: 2.3 })).toBe('calm'); // coffee time, lofi
    expect(classifyMood({ energy: 0.77, brightness: 0.71, onsetRate: 3.6 })).toBe('funk'); // Get Lucky
    expect(classifyMood({ energy: 0.78, brightness: 0.97, onsetRate: 0.5 })).toBe('hard'); // song2, saturé
    expect(classifyMood({ energy: 0.72, brightness: 0.4, onsetRate: 2 })).toBe('groove');
  });

  it('se met en pause quand il n\'y a quasiment plus de son', () => {
    expect(classifyMood({ energy: 0.1, brightness: 0.9, onsetRate: 5 })).toBe('idle');
  });
});

describe('spectralCentroid', () => {
  it('donne le centre de gravité du spectre en Hz', () => {
    // 4 bins of 1 kHz (sample rate 8 kHz): all the energy in bin 2 = 2 kHz.
    expect(spectralCentroid(new Uint8Array([0, 0, 200, 0]), 8000)).toBe(2000);
    expect(spectralCentroid(new Uint8Array([100, 0, 0, 100]), 8000)).toBe(1500);
    expect(spectralCentroid(new Uint8Array(4), 8000)).toBe(0);
  });
});

describe('MoodDetector', () => {
  /** Spectra with all the energy in the low bins (under ~2 kHz): a dull sound, never "hard". */
  const lowSpectrum = (value: number) => new Uint8Array(1024).map((_, i) => (i < 100 ? value : 0));
  const quiet = lowSpectrum(20);
  const hit = lowSpectrum(200);
  /** Levels on the meter scale: 0.06 ≈ -24 dB (calm), 0.6 ≈ -4 dB (loud). */
  const soft = 0.06;
  const loud = 0.6;

  it('repère une attaque, pulse à 1 puis retombe', () => {
    const detector = new MoodDetector();
    for (let t = 0; t < 500; t += 16) detector.update(quiet, 44100, loud, t);

    const onHit = detector.update(hit, 44100, loud, 516);
    expect(onHit.pulse).toBe(1);

    const later = detector.update(quiet, 44100, loud, 700);
    expect(later.pulse).toBeLessThan(0.4);
  });

  it("compte les attaques par seconde : 4 coups par seconde, c'est funk", () => {
    const detector = new MoodDetector();
    let frame = detector.update(quiet, 44100, loud, 0);
    // 16 frames per beat at ~16 ms: one hit every 250 ms, for 6 seconds.
    for (let i = 1; i <= 375; i++) frame = detector.update(i % 16 === 0 ? hit : quiet, 44100, loud, i * 16);
    expect(frame.features.onsetRate).toBeGreaterThanOrEqual(3.5);
    expect(frame.mood).toBe('funk');
  });

  it("part de la pause tout de suite quand la musique démarre, et y revient au silence", () => {
    const detector = new MoodDetector();
    expect(detector.update(null, 44100, 0, 0).mood).toBe('idle');
    // A quiet but audible sound (-24 dB): calm from the first frame, without climbing from silence.
    expect(detector.update(quiet, 44100, soft, 16).mood).toBe('calm');
    const silent = detector.update(null, 44100, 0, 3000);
    expect(silent.mood).toBe('idle');
  });

  it("ne change pas d'ambiance sur un simple passage plus fort", () => {
    const detector = new MoodDetector();
    let frame = detector.update(quiet, 44100, soft, 0);
    for (let t = 16; t < 3000; t += 16) frame = detector.update(quiet, 44100, soft, t);
    expect(frame.mood).toBe('calm');
    // 300 ms much louder: not enough to win the vote of the last 2.5 s.
    for (let t = 3000; t < 3300; t += 16) frame = detector.update(quiet, 44100, 1, t);
    expect(frame.mood).toBe('calm');
  });
});
