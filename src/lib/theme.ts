import type { ColorSchemePreference } from './types';

const STORAGE_KEY = 'color-scheme';

export function getStoredColorScheme(): ColorSchemePreference {
  if (typeof window === 'undefined') return 'system';
  try {
    const val = window.localStorage.getItem(STORAGE_KEY);
    if (val === 'light' || val === 'dark') return val;
  } catch {
    // Ignore storage errors (e.g. blocked site data)
  }
  return 'system';
}

export function getSystemColorScheme(): 'light' | 'dark' {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyColorScheme(pref: ColorSchemePreference): void {
  if (typeof document === 'undefined') return;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  const content = pref === 'system' ? 'light dark' : pref;
  if (meta) {
    meta.content = content;
  } else {
    const created = document.createElement('meta');
    created.name = 'color-scheme';
    created.content = content;
    document.head.appendChild(created);
  }
  const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (themeMeta) {
    const resolved = pref === 'system' ? getSystemColorScheme() : pref;
    themeMeta.content = resolved === 'dark' ? '#0D1412' : '#0F6E56';
  }
}

export function setColorSchemePreference(pref: ColorSchemePreference): void {
  try {
    if (pref === 'system') {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, pref);
    }
  } catch {
    // Still apply even if persistence is unavailable
  }
  applyColorScheme(pref);
}

export function subscribeColorScheme(onChange: (pref: ColorSchemePreference) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handleStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY || e.key === null) {
      const next = getStoredColorScheme();
      applyColorScheme(next);
      onChange(next);
    }
  };
  window.addEventListener('storage', handleStorage);
  return () => window.removeEventListener('storage', handleStorage);
}
