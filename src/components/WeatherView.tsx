import React from 'react';
import {
  AlertTriangle,
  CloudLightning,
  CloudRain,
  Compass,
  RefreshCw,
  ShieldCheck,
  Thermometer,
  Wind,
} from 'lucide-react';
import { describeWmoCode } from '../services/weatherService';
import type { WeatherSnapshot } from '../types/ride';

interface WeatherViewProps {
  weather: WeatherSnapshot | null;
  loading: boolean;
  onRefresh: () => void;
  gpsLat: number | null;
  gpsLng: number | null;
}

export const WeatherView: React.FC<WeatherViewProps> = ({
  weather,
  loading,
  onRefresh,
  gpsLat,
  gpsLng,
}) => {
  return (
    <div className="space-y-5">
      {/* Top Station Summary */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">Alertas Meteorológicas en Ruta</h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {gpsLat !== null && gpsLng !== null
                ? `Coordenadas GPS: ${gpsLat.toFixed(4)}, ${gpsLng.toFixed(4)}`
                : 'Ubicación de referencia: Buenos Aires, Argentina (esperando GPS)'}
              {weather ? ` · Actualizado ${new Date(weather.fetchedAt).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}` : ''}
              {weather?.fromCache ? ' · Caché offline' : ''}
            </p>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Actualizar clima
          </button>
        </div>

        {weather ? (
          <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-4">
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <Thermometer className="w-4 h-4 text-orange-500" />
                <span>Temperatura</span>
              </div>
              <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {weather.temperatureC.toFixed(1)} °C
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{weather.conditionLabel}</p>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-4">
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <Wind className="w-4 h-4 text-sky-500" />
                <span>Viento sostenido</span>
              </div>
              <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {Math.round(weather.windKmh)} km/h
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 font-mono tabular-nums">
                <Compass className="w-3 h-3" /> {Math.round(weather.windDirectionDeg)}°
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-4">
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <Wind className="w-4 h-4 text-amber-500" />
                <span>Ráfagas máximas</span>
              </div>
              <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {Math.round(weather.gustKmh)} km/h
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {weather.gustKmh >= 42 ? 'Atención viento lateral' : 'Ráfagas moderadas'}
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-4">
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <CloudRain className="w-4 h-4 text-sky-600" />
                <span>Precipitación</span>
              </div>
              <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {weather.precipMm.toFixed(1)} mm
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                Humedad {Math.round(weather.humidityPct)}%
              </p>
            </div>
          </div>
        ) : (
          <p className="mt-5 text-sm text-slate-500 dark:text-slate-400">
            {loading ? 'Consultando servicio meteorológico...' : 'Sin datos meteorológicos en caché todavía.'}
          </p>
        )}
      </div>

      {/* Priority Alerts: Rain, Storm, Strong Wind & Gusts */}
      {weather && (
        <div className="space-y-3">
          {weather.alerts.length === 0 ? (
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/25 p-5 flex items-center gap-3">
              <ShieldCheck className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div>
                <h3 className="text-sm font-bold text-emerald-950 dark:text-emerald-200">
                  Condiciones aptas para pedalear
                </h3>
                <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-0.5">
                  No se detectan alertas activas de lluvia intensa, tormentas eléctricas, viento fuerte ni ráfagas peligrosas en las próximas 3 horas.
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {weather.alerts.map((alert) => (
                <div
                  key={alert.id}
                  className={`rounded-2xl border p-5 flex items-start gap-3.5 ${
                    alert.severity === 'danger'
                      ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/35'
                      : 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30'
                  }`}
                >
                  {alert.type === 'storm' ? (
                    <CloudLightning className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  ) : alert.type === 'rain' ? (
                    <CloudRain className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">{alert.title}</h3>
                      <span className="text-xs font-mono font-bold tabular-nums text-slate-800 dark:text-slate-200">
                        {alert.valueLabel}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{alert.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 12-Hour Cyclist Forecast Table */}
      {weather && weather.hourly.length > 0 && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">Pronóstico horario (próximas 12 h)</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-4 font-semibold">Hora</th>
                  <th className="py-2 pr-4 font-semibold">Condición</th>
                  <th className="py-2 pr-4 font-semibold">Temp</th>
                  <th className="py-2 pr-4 font-semibold">Lluvia</th>
                  <th className="py-2 pr-4 font-semibold">Viento</th>
                  <th className="py-2 font-semibold">Ráfagas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                {weather.hourly.map((h) => (
                  <tr key={h.timeIso} className="text-slate-800 dark:text-slate-200">
                    <td className="py-2.5 pr-4 font-semibold">{h.hourLabel}</td>
                    <td className="py-2.5 pr-4 font-sans">{describeWmoCode(h.weatherCode)}</td>
                    <td className="py-2.5 pr-4">{Math.round(h.temperatureC)} °C</td>
                    <td className="py-2.5 pr-4">
                      {h.precipProb}% · {h.precipMm.toFixed(1)} mm
                    </td>
                    <td className="py-2.5 pr-4">{Math.round(h.windKmh)} km/h</td>
                    <td className={`py-2.5 font-semibold ${h.gustKmh >= 42 ? 'text-orange-600 dark:text-orange-400' : ''}`}>
                      {Math.round(h.gustKmh)} km/h
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
