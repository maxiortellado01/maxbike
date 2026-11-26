/**
 * Offline NOAA astronomical sunrise/sunset calculator from GPS coordinates and local clock.
 * Works 100% without internet across all latitudes in Argentina (including Patagonia).
 */

export interface SolarDaylightStatus {
  sunrise: Date;
  sunset: Date;
  sunriseLabel: string;
  sunsetLabel: string;
  isDaylight: boolean;
  minutesUntilSunset: number;
  minutesUntilSunrise: number;
  warningLevel: 'none' | 'soon' | 'urgent' | 'night';
  remainingLabel: string;
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const ZENITH_OFFICIAL = 90.833;

function dayOfYear(d: Date): number {
  const start = new Date(d.getFullYear(), 0, 0);
  const diff = d.getTime() - start.getTime() + (start.getTimezoneOffset() - d.getTimezoneOffset()) * 60_000;
  return Math.floor(diff / 86_400_000);
}

function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function computeSunEventUtcHours(lat: number, lng: number, d: Date, isSunrise: boolean): number | null {
  const n = dayOfYear(d);
  const lngHour = lng / 15;
  const t = isSunrise ? n + (6 - lngHour) / 24 : n + (18 - lngHour) / 24;

  const meanAnomaly = 0.9856 * t - 3.289;
  const trueLng = normalizeDeg(
    meanAnomaly +
      1.916 * Math.sin(meanAnomaly * DEG2RAD) +
      0.02 * Math.sin(2 * meanAnomaly * DEG2RAD) +
      282.634
  );

  let rightAscension = normalizeDeg(Math.atan(0.91764 * Math.tan(trueLng * DEG2RAD)) * RAD2DEG);
  const lQuadrant = Math.floor(trueLng / 90) * 90;
  const raQuadrant = Math.floor(rightAscension / 90) * 90;
  rightAscension = (rightAscension + (lQuadrant - raQuadrant)) / 15;

  const sinDec = 0.39782 * Math.sin(trueLng * DEG2RAD);
  const cosDec = Math.cos(Math.asin(sinDec));

  const cosH =
    (Math.cos(ZENITH_OFFICIAL * DEG2RAD) - sinDec * Math.sin(lat * DEG2RAD)) /
    (cosDec * Math.cos(lat * DEG2RAD));

  if (cosH > 1 || cosH < -1) return null;

  const hDeg = isSunrise ? 360 - Math.acos(cosH) * RAD2DEG : Math.acos(cosH) * RAD2DEG;
  const hHours = hDeg / 15;

  const localMeanTime = hHours + rightAscension - 0.06571 * t - 6.622;
  const utcHours = ((localMeanTime - lngHour) % 24 + 24) % 24;
  return utcHours;
}

function utcHoursToLocalDate(baseDate: Date, utcHours: number): Date {
  const wholeHours = Math.floor(utcHours);
  const minsFloat = (utcHours - wholeHours) * 60;
  const wholeMins = Math.floor(minsFloat);
  const secs = Math.round((minsFloat - wholeMins) * 60);

  // Start from UTC midnight of the local calendar day, then align to the nearest occurrence within ±12h of noon local
  const localNoon = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate(), 12, 0, 0).getTime();
  const candidates = [-1, 0, 1].map((dayOffset) =>
    Date.UTC(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + dayOffset, wholeHours, wholeMins, secs)
  );
  let best = candidates[1];
  let bestDiff = Math.abs(best - localNoon);
  for (const ts of candidates) {
    const diff = Math.abs(ts - localNoon);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = ts;
    }
  }
  return new Date(best);
}

function formatClockHHMM(d: Date): string {
  return d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function formatMinutesSpan(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hrs <= 0) return `${rem} min`;
  if (rem === 0) return `${hrs} h`;
  return `${hrs}h ${rem}m`;
}

export function getSolarDaylightStatus(lat: number, lng: number, now = new Date()): SolarDaylightStatus | null {
  const riseUtc = computeSunEventUtcHours(lat, lng, now, true);
  const setUtc = computeSunEventUtcHours(lat, lng, now, false);
  if (riseUtc === null || setUtc === null) return null;

  const sunrise = utcHoursToLocalDate(now, riseUtc);
  const sunset = utcHoursToLocalDate(now, setUtc);
  const nowMs = now.getTime();
  const isDaylight = nowMs >= sunrise.getTime() && nowMs < sunset.getTime();

  const minutesUntilSunset = Math.round((sunset.getTime() - nowMs) / 60_000);

  // If past sunset today, compute tomorrow's sunrise
  let nextSunrise = sunrise;
  if (nowMs >= sunrise.getTime()) {
    const tomorrow = new Date(now.getTime() + 86_400_000);
    const nextRiseUtc = computeSunEventUtcHours(lat, lng, tomorrow, true);
    if (nextRiseUtc !== null) {
      nextSunrise = utcHoursToLocalDate(tomorrow, nextRiseUtc);
    }
  }
  const minutesUntilSunrise = Math.max(0, Math.round((nextSunrise.getTime() - nowMs) / 60_000));

  let warningLevel: SolarDaylightStatus['warningLevel'] = 'none';
  if (!isDaylight) {
    warningLevel = 'night';
  } else if (minutesUntilSunset <= 25) {
    warningLevel = 'urgent';
  } else if (minutesUntilSunset <= 60) {
    warningLevel = 'soon';
  }

  const remainingLabel = isDaylight
    ? `${formatMinutesSpan(minutesUntilSunset)} de luz`
    : `Amanece ${formatClockHHMM(nextSunrise)}`;

  return {
    sunrise,
    sunset,
    sunriseLabel: formatClockHHMM(sunrise),
    sunsetLabel: formatClockHHMM(sunset),
    isDaylight,
    minutesUntilSunset,
    minutesUntilSunrise,
    warningLevel,
    remainingLabel,
  };
}
