import { useEffect, useMemo, useState } from 'react';
import { getSolarDaylightStatus } from '../services/solarCalc';
import type { ThemePreference } from '../types/ride';

const STORAGE_KEY = 'pedalsur_theme_pref';
const LAST_COORDS_KEY = 'maxbike_last_coords_v1';
const DEFAULT_LAT = -34.6037;
const DEFAULT_LNG = -58.3816;

function readSavedCoords(): { lat: number; lng: number } {
  try {
    const raw = localStorage.getItem(LAST_COORDS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { lat?: number; lng?: number };
      if (
        typeof parsed.lat === 'number' &&
        typeof parsed.lng === 'number' &&
        Number.isFinite(parsed.lat) &&
        Number.isFinite(parsed.lng)
      ) {
        return { lat: parsed.lat, lng: parsed.lng };
      }
    }
  } catch {
    // Ignore storage errors
  }
  return { lat: DEFAULT_LAT, lng: DEFAULT_LNG };
}

function isAstronomicalNight(lat: number, lng: number, date: Date): boolean {
  const solar = getSolarDaylightStatus(lat, lng, date);
  if (solar) {
    return !solar.isDaylight;
  }
  const mins = date.getHours() * 60 + date.getMinutes();
  return mins >= 19 * 60 + 30 || mins < 6 * 60 + 30;
}

export function useThemeMode(gpsLat?: number | null, gpsLng?: number | null) {
  const [preference, setPreferenceState] = useState<ThemePreference>(() => {
    const saved = localStorage.getItem(STORAGE_KEY) as ThemePreference | null;
    return saved && ['auto', 'light', 'dark'].includes(saved) ? saved : 'auto';
  });

  const [coords, setCoords] = useState<{ lat: number; lng: number }>(readSavedCoords);

  // Persist last known GPS coords so astronomical sunset night mode is accurate even offline on cold boot
  useEffect(() => {
    if (
      typeof gpsLat === 'number' &&
      typeof gpsLng === 'number' &&
      Number.isFinite(gpsLat) &&
      Number.isFinite(gpsLng)
    ) {
      const movedEnough =
        Math.abs(gpsLat - coords.lat) > 0.05 || Math.abs(gpsLng - coords.lng) > 0.05;
      if (movedEnough) {
        const next = { lat: Number(gpsLat.toFixed(3)), lng: Number(gpsLng.toFixed(3)) };
        setCoords(next);
        try {
          localStorage.setItem(LAST_COORDS_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage errors
        }
      }
    }
  }, [coords.lat, coords.lng, gpsLat, gpsLng]);

  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem(STORAGE_KEY) as ThemePreference | null;
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    const initCoords = readSavedCoords();
    return isAstronomicalNight(initCoords.lat, initCoords.lng, new Date());
  });

  const [solarTick, setSolarTick] = useState(0);

  useEffect(() => {
    const computeDark = () => {
      if (preference === 'dark') return true;
      if (preference === 'light') return false;
      return isAstronomicalNight(coords.lat, coords.lng, new Date());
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
    const interval = setInterval(() => {
      applyTheme();
      setSolarTick((t) => t + 1);
    }, 30_000);
    return () => clearInterval(interval);
  }, [coords.lat, coords.lng, preference]);

  const solarWindow = useMemo(() => {
    const st = getSolarDaylightStatus(coords.lat, coords.lng, new Date());
    return st ? { sunriseLabel: st.sunriseLabel, sunsetLabel: st.sunsetLabel } : null;
  }, [coords.lat, coords.lng, solarTick]);

  const setPreference = (next: ThemePreference) => {
    localStorage.setItem(STORAGE_KEY, next);
    setPreferenceState(next);
  };

  return {
    preference,
    setPreference,
    isDark,
    solarWindow,
  };
}
