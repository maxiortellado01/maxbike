import type { HourlyForecastPoint, WeatherAlert, WeatherSnapshot } from '../types/ride';
import { getWeatherCache, saveWeatherCache } from './offlineDb';

const WMO_LABELS: Record<number, string> = {
  0: 'Cielo despejado',
  1: 'Mayormente despejado',
  2: 'Parcialmente nublado',
  3: 'Nublado',
  45: 'Niebla',
  48: 'Niebla con escarcha',
  51: 'Llovizna ligera',
  53: 'Llovizna moderada',
  55: 'Llovizna intensa',
  61: 'Lluvia ligera',
  63: 'Lluvia moderada',
  65: 'Lluvia fuerte',
  71: 'Nieve ligera',
  73: 'Nieve moderada',
  75: 'Nieve intensa',
  80: 'Chaparrones leves',
  81: 'Chaparrones moderados',
  82: 'Chaparrones violentos',
  95: 'Tormenta eléctrica',
  96: 'Tormenta con granizo leve',
  99: 'Tormenta con granizo fuerte',
};

export function describeWmoCode(code: number): string {
  return WMO_LABELS[code] || 'Condición variable';
}

export function evaluateCyclingAlerts(
  weatherCode: number,
  precipMm: number,
  windKmh: number,
  gustKmh: number,
  hourly: HourlyForecastPoint[]
): WeatherAlert[] {
  const alerts: WeatherAlert[] = [];
  const next3Hours = hourly.slice(0, 3);
  const maxHourlyProb = next3Hours.reduce((m, h) => Math.max(m, h.precipProb), 0);
  const maxHourlyCape = next3Hours.reduce((m, h) => Math.max(m, h.cape), 0);
  const hasStormCodeSoon = [95, 96, 99].includes(weatherCode) || next3Hours.some((h) => [95, 96, 99].includes(h.weatherCode));

  // 1. Tormenta eléctrica
  if (hasStormCodeSoon || maxHourlyCape >= 1200) {
    alerts.push({
      id: 'alert-storm',
      type: 'storm',
      severity: 'danger',
      title: 'Alerta de tormenta eléctrica',
      detail: hasStormCodeSoon
        ? 'Se registran o prevén tormentas en las próximas 3 horas. Buscá refugio seguro y evitá zonas abiertas.'
        : 'Inestabilidad convectiva alta en la zona; posible desarrollo de tormenta.',
      valueLabel: maxHourlyCape > 0 ? `CAPE ${Math.round(maxHourlyCape)} J/kg` : 'Actividad eléctrica',
    });
  }

  // 2. Lluvia
  const isRainingNow = precipMm >= 0.3 || [51, 53, 55, 61, 63, 65, 80, 81, 82].includes(weatherCode);
  if (isRainingNow || maxHourlyProb >= 55) {
    const heavy = precipMm >= 3.0 || [65, 82].includes(weatherCode);
    alerts.push({
      id: 'alert-rain',
      type: 'rain',
      severity: heavy ? 'danger' : 'warning',
      title: isRainingNow ? 'Lluvia activa en ruta' : 'Probabilidad alta de lluvia',
      detail: isRainingNow
        ? 'Calzada húmeda y menor distancia de frenado. Reducí velocidad en curvas y descensos.'
        : `Probabilidad de precipitación del ${maxHourlyProb}% en las próximas 3 horas.`,
      valueLabel: isRainingNow ? `${precipMm.toFixed(1)} mm/h` : `${maxHourlyProb}% prob.`,
    });
  }

  // 3. Ráfagas de viento
  if (gustKmh >= 42) {
    const severe = gustKmh >= 65;
    alerts.push({
      id: 'alert-gust',
      type: 'gust',
      severity: severe ? 'danger' : 'warning',
      title: severe ? 'Ráfagas peligrosas de viento' : 'Ráfagas fuertes en la zona',
      detail: 'Precaución con el viento lateral al cruzar puentes, rutas abiertas o al ser superado por camiones.',
      valueLabel: `${Math.round(gustKmh)} km/h`,
    });
  }

  // 4. Viento sostenido fuerte
  if (windKmh >= 28) {
    const severe = windKmh >= 45;
    alerts.push({
      id: 'alert-wind',
      type: 'wind',
      severity: severe ? 'danger' : 'warning',
      title: 'Viento fuerte sostenido',
      detail: 'Resistencia aerodinámica elevada. Planificá hidratación y regulá el ritmo.',
      valueLabel: `${Math.round(windKmh)} km/h`,
    });
  }

  return alerts;
}

export async function fetchRealtimeWeather(lat: number, lng: number, forceOffline = false): Promise<WeatherSnapshot | null> {
  if (forceOffline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return getWeatherCache();
  }

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m&hourly=temperature_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,cape&forecast_days=1&timezone=auto`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Weather HTTP ${res.status}`);
    const data = await res.json();

    const nowMs = Date.now();
    const hourlyTimes: string[] = data.hourly?.time || [];
    const hourly: HourlyForecastPoint[] = [];

    for (let i = 0; i < hourlyTimes.length; i++) {
      const tMs = Date.parse(hourlyTimes[i]);
      if (!Number.isNaN(tMs) && tMs >= nowMs - 3600_000 && hourly.length < 12) {
        hourly.push({
          timeIso: hourlyTimes[i],
          hourLabel: hourlyTimes[i].slice(11, 16),
          temperatureC: Number(data.hourly.temperature_2m?.[i] ?? 0),
          precipMm: Number(data.hourly.precipitation?.[i] ?? 0),
          precipProb: Number(data.hourly.precipitation_probability?.[i] ?? 0),
          windKmh: Number(data.hourly.wind_speed_10m?.[i] ?? 0),
          gustKmh: Number(data.hourly.wind_gusts_10m?.[i] ?? 0),
          weatherCode: Number(data.hourly.weather_code?.[i] ?? 0),
          cape: Number(data.hourly.cape?.[i] ?? 0),
        });
      }
    }

    const cur = data.current || {};
    const weatherCode = Number(cur.weather_code ?? 0);
    const precipMm = Number(cur.precipitation ?? 0);
    const windKmh = Number(cur.wind_speed_10m ?? 0);
    const gustKmh = Number(cur.wind_gusts_10m ?? 0);

    const snapshot: WeatherSnapshot = {
      lat,
      lng,
      fetchedAt: Date.now(),
      temperatureC: Number(cur.temperature_2m ?? 0),
      apparentTempC: Number(cur.apparent_temperature ?? 0),
      humidityPct: Number(cur.relative_humidity_2m ?? 0),
      precipMm,
      windKmh,
      windDirectionDeg: Number(cur.wind_direction_10m ?? 0),
      gustKmh,
      weatherCode,
      conditionLabel: describeWmoCode(weatherCode),
      alerts: evaluateCyclingAlerts(weatherCode, precipMm, windKmh, gustKmh, hourly),
      hourly,
      fromCache: false,
    };

    await saveWeatherCache(snapshot);
    return snapshot;
  } catch {
    return getWeatherCache();
  }
}

export async function fetchElevationFallback(lat: number, lng: number): Promise<number | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
  try {
    const res = await fetch(
      `https://api.open-meteo.com/v1/elevation?latitude=${lat.toFixed(5)}&longitude=${lng.toFixed(5)}`
    );
    if (!res.ok) return null;
    const data = await res.json();
    const ele = data?.elevation?.[0];
    return typeof ele === 'number' && Number.isFinite(ele) ? ele : null;
  } catch {
    return null;
  }
}
