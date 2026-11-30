import { effect, Injectable, signal } from '@angular/core';

export type Theme = 'light' | 'dark';

/** Same key as the inline script of index.html, which applies the theme before Angular starts. */
export const THEME_KEY = 'gpc_theme';

/** Saved choice first, otherwise dark: the jazz club look of the site. */
export function initialTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Private mode or blocked storage: fall back to the system setting.
  }
  return 'dark';
}

/**
 * Light / dark theme. The CSS reads the data-theme attribute of <html>
 * (see the :root[data-theme='dark'] block of styles.css).
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly theme = signal<Theme>(initialTheme());

  constructor() {
    effect(() => (document.documentElement.dataset['theme'] = this.theme()));
  }

  toggle(): void {
    const next: Theme = this.theme() === 'dark' ? 'light' : 'dark';
    this.theme.set(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // The theme still changes for this visit, it is just not remembered.
    }
  }
}
