import { cropRect } from './crop';

describe('cropRect', () => {
  it('prend le plus grand carré, centré', () => {
    expect(cropRect(400, 200, 1, 0.5, 0.5)).toEqual({ sx: 100, sy: 0, size: 200 });
  });

  it('réduit le carré quand on zoome', () => {
    expect(cropRect(400, 200, 2, 0, 1)).toEqual({ sx: 0, sy: 100, size: 100 });
  });

  it("ne sort jamais de l'image", () => {
    expect(cropRect(200, 400, 0.2, -3, 9)).toEqual({ sx: 0, sy: 200, size: 200 });
  });
});
