'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type Theme = 'light' | 'dark';
export const THEME_STORAGE_KEY = 'tht_theme';

type ThemeContextValue = {
  theme: Theme;
  /** 'system' cho phép theo OS; vẫn lưu 'light' | 'dark' cho phần còn lại của giao diện. */
  resolved: 'light' | 'dark';
  setTheme: (theme: Theme) => void;
  toggle: () => void;
};

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  resolved: 'light',
  setTheme: () => {},
  toggle: () => {},
});

function systemTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [stored, setStored] = useState<Theme | 'system'>('system');
  const [resolved, setResolved] = useState<'light' | 'dark'>('light');

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => setResolved(stored === 'system' ? systemTheme() : stored);
    sync();
    const listener = (event: MediaQueryListEvent) => {
      if (stored === 'system') setResolved(event.matches ? 'dark' : 'light');
    };
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, [stored]);

  const theme: Theme = stored === 'system' ? resolved : stored;

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', resolved === 'dark');
    root.style.colorScheme = resolved;
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, stored);
    } catch {
      /* bỏ qua */
    }
    const meta = document.querySelector('meta[name="color-scheme"]') as HTMLMetaElement | null;
    if (meta) meta.content = resolved;
  }, [resolved, stored]);

  const value = {
    theme: theme as Theme,
    resolved,
    setTheme: (next: Theme) => {
      const nextTheme: Theme = next === 'dark' ? 'dark' : 'light';
      if (nextTheme === resolved) return;
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
        } catch {
          /* bỏ qua */
        }
        setStored(nextTheme);
        setResolved(nextTheme);
      }
    },
    toggle: () => {
      const next: Theme = resolved === 'dark' ? 'light' : 'dark';
      const nextTheme: Theme = next;
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
        } catch {
          /* bỏ qua */
        }
        setStored(nextTheme);
        setResolved(nextTheme);
      }
    },
  };

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
