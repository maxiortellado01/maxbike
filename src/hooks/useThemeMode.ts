import { useEffect, useState } from 'react';
import type { ThemePreference } from '../types/ride';

const STORAGE_KEY = 'pedalsur_theme_pref';

function isNightHour(date: Date): boolean {
  const mins = date.getHours() * 60 + date.getMinutes();
  // Night mode from 19:30 to 06:30
  return mins >= 19 * 60 + 30 || mins < 6 * 60 + 30;
}

export function useThemeMode() {
  const [preference, setPreferenceState] = useState<ThemePreference>(() => {
    const saved = localStorage.getItem(STORAGE_KEY) as ThemePreference | null;
    return saved && ['auto', 'light', 'dark'].includes(saved) ? saved : 'auto';
  });

  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem(STORAGE_KEY) as ThemePreference | null;
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return isNightHour(new Date());
  });

  useEffect(() => {
    const computeDark = () => {
      if (preference === 'dark') return true;
      if (preference === 'light') return false;
      return isNightHour(new Date());
    };

    const applyTheme = () => {
      const dark = computeDark();
      setIsDark(dark);
      const root = document.documentElement;
      if (dark) {
        root.classList.add('dark');
      } else {
        root.classList.remove('dark');
      }
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) {
        meta.setAttribute('content', dark ? '#090E17' : '#0284C7');
      }
    };

    applyTheme();
    const interval = setInterval(applyTheme, 30_000);
    return () => clearInterval(interval);
  }, [preference]);

  const setPreference = (next: ThemePreference) => {
    localStorage.setItem(STORAGE_KEY, next);
    setPreferenceState(next);
  };

  return {
    preference,
    setPreference,
    isDark,
  };
}
