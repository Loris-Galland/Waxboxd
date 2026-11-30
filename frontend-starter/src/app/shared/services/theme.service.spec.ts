import { TestBed } from '@angular/core/testing';
import { initialTheme, THEME_KEY, ThemeService } from './theme.service';

describe('ThemeService', () => {
  beforeEach(() => localStorage.clear());

  afterEach(() => vi.restoreAllMocks());

  it('est sombre quand rien n\'est enregistré', () => {
    expect(initialTheme()).toBe('dark');
  });

  it('préfère le choix enregistré', () => {
    localStorage.setItem(THEME_KEY, 'light');
    expect(initialTheme()).toBe('light');
  });

  it('bascule le thème, le pose sur <html> et le retient', () => {
    localStorage.setItem(THEME_KEY, 'light');
    const service = TestBed.inject(ThemeService);
    TestBed.tick();
    expect(document.documentElement.dataset['theme']).toBe('light');

    service.toggle();
    TestBed.tick();
    expect(service.theme()).toBe('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
  });
});
