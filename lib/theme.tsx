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

function readStoredTheme(): Theme | 'system' {
  if (typeof window === 'undefined') return 'system';
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  } catch {
    /* bỏ qua */
  }
  return 'system';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [stored, setStored] = useState<Theme | 'system'>('system');
  const [resolved, setResolved] = useState<'light' | 'dark'>('light');
  const [initialized, setInitialized] = useState(false);

  // Đọc lựa chọn theme đã lưu sau khi mount để không lệch hydration và không ghi đè localStorage.
  useEffect(() => {
    const timer = setTimeout(() => {
      const initial = readStoredTheme();
      setStored(initial);
      setResolved(initial === 'system' ? systemTheme() : initial);
      setInitialized(true);
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!initialized) return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = (event: MediaQueryListEvent) => {
      if (stored === 'system') setResolved(event.matches ? 'dark' : 'light');
    };
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, [stored, initialized]);

  const theme: Theme = stored === 'system' ? resolved : stored;

  useEffect(() => {
    if (!initialized) return;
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
  }, [resolved, stored, initialized]);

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
