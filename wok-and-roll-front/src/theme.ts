// The colour theme of the site: light or dark. The guest's choice is kept in localStorage; until
// there is one, the theme follows the system (and its changes). index.html sets the theme before
// the first paint, so the page never flashes light; this file keeps it up to date afterwards.
import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';

const STORAGE_KEY = 'theme';
/** The canvas colours, for the browser's toolbar on a phone. */
const THEME_COLOR: Record<Theme, string> = { light: '#f8f5ee', dark: '#12110f' };

const listeners = new Set<() => void>();

function systemDark(): MediaQueryList | null {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;
}

function savedTheme(): Theme | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[theme]);
  listeners.forEach((listener) => listener());
}

export function currentTheme(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

/** The guest's choice: applied at once and kept for the next visits. */
export function setTheme(theme: Theme) {
  try {
    window.localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Private mode: the theme lasts for this visit only.
  }
  apply(theme);
}

/** Once, before the app renders: the saved theme, else the system one, which it then follows. */
export function startTheme() {
  const media = systemDark();
  apply(savedTheme() ?? (media?.matches ? 'dark' : 'light'));
  media?.addEventListener('change', (event) => {
    if (!savedTheme()) apply(event.matches ? 'dark' : 'light');
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The current theme; re-renders when it changes. */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, currentTheme, () => 'light');
}
