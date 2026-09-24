import { useSyncExternalStore } from 'react';
type Theme = 'dark' | 'light';
const key = 'cavalry.theme',
  event = 'cavalry-theme-change';
const current = (): Theme =>
  document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  window.dispatchEvent(new Event(event));
}
export function initializeTheme() {
  let value: string | null = null;
  try {
    value = localStorage.getItem(key) ?? localStorage.getItem('cavalry.desktop.theme');
  } catch {
    /* Storage is optional. */
  }
  apply(value === 'light' ? 'light' : 'dark');
  window.addEventListener('storage', (e) => {
    if (e.key === key || e.key === null) apply(e.newValue === 'light' ? 'light' : 'dark');
  });
}
function subscribe(listener: () => void) {
  window.addEventListener(event, listener);
  return () => window.removeEventListener(event, listener);
}
export function useTheme() {
  const theme = useSyncExternalStore(subscribe, current);
  return {
    theme,
    toggle: () => {
      const next = current() === 'dark' ? 'light' : 'dark';
      apply(next);
      try {
        localStorage.setItem(key, next);
      } catch {
        /* Keep the selected theme in memory. */
      }
    },
  };
}
