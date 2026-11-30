import { triggerIndex } from './oscilloscope';

describe('triggerIndex', () => {
  it('démarre au premier passage par zéro en montant', () => {
    const samples = [0.5, 0.2, -0.3, -0.1, 0.4, 0.8, -0.2];
    expect(triggerIndex(samples, 2)).toBe(4);
  });

  it("garde assez d'échantillons après le déclenchement pour remplir l'écran", () => {
    const samples = [-0.1, 0.1, 0.2, 0.3, -0.5, 0.5];
    // From index 5 there would only be 1 sample left for a window of 3: the crossing at 1 is used.
    expect(triggerIndex(samples, 3)).toBe(1);
  });

  it('commence au début sans passage par zéro (silence)', () => {
    expect(triggerIndex(new Float32Array(2048), 1024)).toBe(0);
  });
});
