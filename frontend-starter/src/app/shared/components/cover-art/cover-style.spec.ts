import { coverStyle } from './cover-style';

describe('coverStyle', () => {
  it('donne toujours la même pochette à une même musique', () => {
    expect(coverStyle('6ab4e70b55c9403b4bc1b883')).toEqual(coverStyle('6ab4e70b55c9403b4bc1b883'));
  });

  it('donne des pochettes différentes à des musiques différentes', () => {
    const ids = Array.from({ length: 30 }, (_, i) => `6b0dd7361f9b70cf13507e${i.toString(16).padStart(2, '0')}`);
    expect(new Set(ids.map((id) => coverStyle(id).background)).size).toBeGreaterThan(27);
  });
});
