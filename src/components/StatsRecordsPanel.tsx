import React, { useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  Check,
  Clock,
  Edit3,
  Flame,
  Gauge,
  Mountain,
  Route as RouteIcon,
  Target,
  TrendingUp,
} from 'lucide-react';
import {
  estimateCyclingCalories,
  formatDistanceKm,
  formatDuration,
} from '../services/geoMath';
import type { Ride } from '../types/ride';

interface StatsRecordsPanelProps {
  rides: Ride[];
  riderWeightKg: number;
  bikeWeightKg: number;
  weeklyGoalKm: number;
  monthlyGoalKm: number;
  onUpdateGoals?: (weeklyGoalKm: number, monthlyGoalKm: number) => void;
  onJumpToRide: (rideId: string) => void;
}

type StatsPeriod = 'week' | 'month' | 'year' | 'all';

const MONTH_SHORT_ES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const DAY_SHORT_ES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

function getMondayStartMs(date: Date): number {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay(); // 0=Sun, 1=Mon
  const diffToMon = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMon);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export const StatsRecordsPanel: React.FC<StatsRecordsPanelProps> = ({
  rides,
  riderWeightKg,
  bikeWeightKg,
  weeklyGoalKm,
  monthlyGoalKm,
  onUpdateGoals,
  onJumpToRide,
}) => {
  const [period, setPeriod] = useState<StatsPeriod>('month');
  const [editingGoals, setEditingGoals] = useState(false);
  const [draftWeekly, setDraftWeekly] = useState(String(weeklyGoalKm));
  const [draftMonthly, setDraftMonthly] = useState(String(monthlyGoalKm));

  const goalsAndStreak = useMemo(() => {
    const now = new Date();
    const weekStartMs = getMondayStartMs(now);
    const monthStartMs = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    let thisWeekMeters = 0;
    let thisMonthMeters = 0;
    const activeWeekStarts = new Set<number>();

    for (const r of rides) {
      if (r.startedAt >= weekStartMs) thisWeekMeters += r.distanceMeters;
      if (r.startedAt >= monthStartMs) thisMonthMeters += r.distanceMeters;
      activeWeekStarts.add(getMondayStartMs(new Date(r.startedAt)));
    }

    const weekMs = 7 * 86_400_000;
    // Current streak: count consecutive calendar weeks ending this week (or last week if this week hasn't started yet)
    let currentStreak = 0;
    let cursor = activeWeekStarts.has(weekStartMs) ? weekStartMs : weekStartMs - weekMs;
    while (activeWeekStarts.has(cursor)) {
      currentStreak++;
      cursor -= weekMs;
    }

    // Best historical streak across all weeks
    const sortedWeeks = Array.from(activeWeekStarts).sort((a, b) => a - b);
    let bestStreak = 0;
    let running = 0;
    for (let i = 0; i < sortedWeeks.length; i++) {
      if (i > 0 && Math.abs(sortedWeeks[i] - sortedWeeks[i - 1] - weekMs) <= 86_400_000) {
        running++;
      } else {
        running = 1;
      }
      if (running > bestStreak) bestStreak = running;
    }

    const thisWeekKm = thisWeekMeters / 1000;
    const thisMonthKm = thisMonthMeters / 1000;
    const weekPct = weeklyGoalKm > 0 ? Math.min(100, Math.round((thisWeekKm / weeklyGoalKm) * 100)) : 0;
    const monthPct = monthlyGoalKm > 0 ? Math.min(100, Math.round((thisMonthKm / monthlyGoalKm) * 100)) : 0;

    return {
      thisWeekKm,
      thisMonthKm,
      weekPct,
      monthPct,
      currentStreak,
      bestStreak,
      rodeThisWeek: activeWeekStarts.has(weekStartMs),
    };
  }, [monthlyGoalKm, rides, weeklyGoalKm]);

  const handleSaveGoals = (e: React.FormEvent) => {
    e.preventDefault();
    const w = Math.max(0, Math.min(2000, Math.round(Number(draftWeekly) || 0)));
    const m = Math.max(0, Math.min(10000, Math.round(Number(draftMonthly) || 0)));
    onUpdateGoals?.(w, m);
    setEditingGoals(false);
  };

  const filteredRides = useMemo(() => {
    const now = Date.now();
    const dayMs = 86_400_000;
    if (period === 'week') {
      return rides.filter((r) => r.startedAt >= now - 7 * dayMs);
    }
    if (period === 'month') {
      return rides.filter((r) => r.startedAt >= now - 30 * dayMs);
    }
    if (period === 'year') {
      const startOfYear = new Date(new Date().getFullYear(), 0, 1).getTime();
      return rides.filter((r) => r.startedAt >= startOfYear);
    }
    return rides;
  }, [period, rides]);

  const summary = useMemo(() => {
    let totalDistanceM = 0;
    let totalMovingSec = 0;
    let totalGainM = 0;
    let totalCalories = 0;

    for (const r of filteredRides) {
      totalDistanceM += r.distanceMeters;
      totalMovingSec += r.movingSeconds;
      totalGainM += r.elevationGainM;
      totalCalories += estimateCyclingCalories(
        r.distanceMeters,
        r.movingSeconds,
        r.elevationGainM,
        riderWeightKg,
        bikeWeightKg
      );
    }

    const avgSpeed =
      totalDistanceM > 0 && totalMovingSec > 0
        ? (totalDistanceM / 1000) / (totalMovingSec / 3600)
        : 0;

    return {
      count: filteredRides.length,
      totalDistanceM,
      totalMovingSec,
      totalGainM,
      totalCalories,
      avgSpeed,
    };
  }, [bikeWeightKg, filteredRides, riderWeightKg]);

  const chartBars = useMemo(() => {
    const now = new Date();

    if (period === 'week') {
      const buckets: Array<{ label: string; km: number }> = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const start = d.getTime();
        const end = start + 86_400_000;
        const km =
          filteredRides
            .filter((r) => r.startedAt >= start && r.startedAt < end)
            .reduce((s, r) => s + r.distanceMeters, 0) / 1000;
        buckets.push({ label: DAY_SHORT_ES[d.getDay()], km });
      }
      return buckets;
    }

    if (period === 'month') {
      // 4 weekly buckets over last 28-30 days
      const buckets: Array<{ label: string; km: number }> = [];
      for (let w = 3; w >= 0; w--) {
        const end = now.getTime() - w * 7 * 86_400_000;
        const start = end - 7 * 86_400_000;
        const km =
          filteredRides
            .filter((r) => r.startedAt >= start && r.startedAt < end)
            .reduce((s, r) => s + r.distanceMeters, 0) / 1000;
        buckets.push({ label: w === 0 ? 'Esta sem.' : `Sem -${w}`, km });
      }
      return buckets;
    }

    if (period === 'year') {
      const yr = now.getFullYear();
      return MONTH_SHORT_ES.map((label, mIdx) => {
        const km =
          filteredRides
            .filter((r) => {
              const d = new Date(r.startedAt);
              return d.getFullYear() === yr && d.getMonth() === mIdx;
            })
            .reduce((s, r) => s + r.distanceMeters, 0) / 1000;
        return { label, km };
      });
    }

    // All time: last 6 active months (or current 6 months if empty)
    const buckets: Array<{ label: string; km: number }> = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const yr = d.getFullYear();
      const mo = d.getMonth();
      const km =
        rides
          .filter((r) => {
            const rd = new Date(r.startedAt);
            return rd.getFullYear() === yr && rd.getMonth() === mo;
          })
          .reduce((s, r) => s + r.distanceMeters, 0) / 1000;
      buckets.push({ label: MONTH_SHORT_ES[mo], km });
    }
    return buckets;
  }, [filteredRides, period, rides]);

  const maxBarKm = Math.max(1, ...chartBars.map((b) => b.km));

  const personalRecords = useMemo(() => {
    if (rides.length === 0) return [];

    const longest = rides.reduce((best, r) => (r.distanceMeters > best.distanceMeters ? r : best), rides[0]);
    const fastestMax = rides.reduce((best, r) => (r.maxSpeedKmh > best.maxSpeedKmh ? r : best), rides[0]);
    const biggestClimb = rides.reduce((best, r) => (r.elevationGainM > best.elevationGainM ? r : best), rides[0]);
    const highestAlt = rides.reduce((best, r) => (r.maxAltitudeM > best.maxAltitudeM ? r : best), rides[0]);
    const longestTime = rides.reduce((best, r) => (r.movingSeconds > best.movingSeconds ? r : best), rides[0]);

    const qualifyingAvg = rides.filter((r) => r.distanceMeters >= 2000);
    const bestAvgSource = qualifyingAvg.length > 0 ? qualifyingAvg : rides;
    const fastestAvg = bestAvgSource.reduce((best, r) => (r.avgSpeedKmh > best.avgSpeedKmh ? r : best), bestAvgSource[0]);

    return [
      {
        id: 'longest',
        label: 'Salida más larga',
        value: `${formatDistanceKm(longest.distanceMeters)} km`,
        ride: longest,
        icon: RouteIcon,
        accent: 'text-orange-600 dark:text-orange-400',
      },
      {
        id: 'fastest_max',
        label: 'Velocidad máxima récord',
        value: `${fastestMax.maxSpeedKmh.toFixed(1)} km/h`,
        ride: fastestMax,
        icon: Gauge,
        accent: 'text-sky-600 dark:text-sky-400',
      },
      {
        id: 'best_avg',
        label: 'Mejor velocidad promedio',
        value: `${fastestAvg.avgSpeedKmh.toFixed(1)} km/h`,
        ride: fastestAvg,
        icon: TrendingUp,
        accent: 'text-emerald-600 dark:text-emerald-400',
      },
      {
        id: 'biggest_climb',
        label: 'Mayor desnivel acumulado',
        value: `+${biggestClimb.elevationGainM} m`,
        ride: biggestClimb,
        icon: Mountain,
        accent: 'text-amber-600 dark:text-amber-400',
      },
      {
        id: 'highest_alt',
        label: 'Punto más alto alcanzado',
        value: `${highestAlt.maxAltitudeM} m`,
        ride: highestAlt,
        icon: Award,
        accent: 'text-violet-600 dark:text-violet-400',
      },
      {
        id: 'longest_time',
        label: 'Más tiempo pedaleando',
        value: formatDuration(longestTime.movingSeconds),
        ride: longestTime,
        icon: Clock,
        accent: 'text-rose-600 dark:text-rose-400',
      },
    ];
  }, [rides]);

  const goalsCard = (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Target className="w-4 h-4 text-emerald-500" />
            Metas y Racha semanal
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Tus objetivos de kilómetros se guardan y sincronizan con tu cuenta de Google.
          </p>
        </div>
        {onUpdateGoals && !editingGoals && (
          <button
            type="button"
            onClick={() => {
              setDraftWeekly(String(weeklyGoalKm));
              setDraftMonthly(String(monthlyGoalKm));
              setEditingGoals(true);
            }}
            className="min-h-[34px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
          >
            <Edit3 className="w-3.5 h-3.5" />
            Editar metas
          </button>
        )}
      </div>

      {editingGoals && (
        <form
          onSubmit={handleSaveGoals}
          className="rounded-xl border border-emerald-500/40 bg-emerald-50/40 dark:bg-emerald-950/20 p-3 flex flex-wrap items-end gap-3"
        >
          <div className="flex-1 min-w-[130px]">
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              Meta semanal (km)
            </label>
            <input
              type="number"
              min={0}
              max={2000}
              value={draftWeekly}
              onChange={(e) => setDraftWeekly(e.target.value)}
              className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
            />
          </div>
          <div className="flex-1 min-w-[130px]">
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              Meta mensual (km)
            </label>
            <input
              type="number"
              min={0}
              max={10000}
              value={draftMonthly}
              onChange={(e) => setDraftMonthly(e.target.value)}
              className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setEditingGoals(false)}
              className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="min-h-[38px] px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1"
            >
              <Check className="w-3.5 h-3.5" />
              Guardar
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* Weekly Streak */}
        <div className="rounded-xl border border-amber-400/35 bg-amber-50/50 dark:bg-amber-950/20 p-3.5 flex flex-col justify-between space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-amber-900 dark:text-amber-200">Racha actual</span>
            <Flame className="w-4 h-4 text-orange-500" />
          </div>
          <p className="font-mono tabular-nums text-2xl font-extrabold text-orange-600 dark:text-amber-400">
            {goalsAndStreak.currentStreak}{' '}
            <span className="text-xs font-sans font-semibold text-slate-600 dark:text-slate-300">
              {goalsAndStreak.currentStreak === 1 ? 'semana seguida' : 'semanas seguidas'}
            </span>
          </p>
          <p className="text-[11px] text-slate-600 dark:text-slate-400">
            Mejor racha histórica: <strong className="font-mono">{goalsAndStreak.bestStreak}</strong> sem.
            {!goalsAndStreak.rodeThisWeek && goalsAndStreak.currentStreak > 0
              ? ' · Salí esta semana para mantenerla'
              : ''}
          </p>
        </div>

        {/* Weekly KM Goal */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-800 dark:text-slate-100">Meta semanal</span>
            <span className="font-mono tabular-nums font-bold text-sky-600 dark:text-sky-400">
              {weeklyGoalKm > 0 ? `${goalsAndStreak.weekPct}%` : 'Sin meta'}
            </span>
          </div>
          <p className="font-mono tabular-nums text-lg font-extrabold text-slate-900 dark:text-white">
            {goalsAndStreak.thisWeekKm.toFixed(1)}{' '}
            <span className="text-xs font-normal text-slate-500">
              / {weeklyGoalKm > 0 ? `${weeklyGoalKm} km` : '--'}
            </span>
          </p>
          <progress
            value={goalsAndStreak.weekPct}
            max={100}
            className={`w-full h-2 rounded-full overflow-hidden [&::-webkit-progress-bar]:bg-slate-200 dark:[&::-webkit-progress-bar]:bg-slate-700 ${
              goalsAndStreak.weekPct >= 100
                ? '[&::-webkit-progress-value]:bg-emerald-500 [&::-moz-progress-bar]:bg-emerald-500'
                : '[&::-webkit-progress-value]:bg-sky-500 [&::-moz-progress-bar]:bg-sky-500'
            }`}
          />
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {weeklyGoalKm <= 0
              ? 'Tocá "Editar metas" para fijar un objetivo'
              : goalsAndStreak.thisWeekKm >= weeklyGoalKm
                ? '¡Meta semanal cumplida!'
                : `Faltan ${(weeklyGoalKm - goalsAndStreak.thisWeekKm).toFixed(1)} km esta semana`}
          </p>
        </div>

        {/* Monthly KM Goal */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-800 dark:text-slate-100">Meta mensual</span>
            <span className="font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
              {monthlyGoalKm > 0 ? `${goalsAndStreak.monthPct}%` : 'Sin meta'}
            </span>
          </div>
          <p className="font-mono tabular-nums text-lg font-extrabold text-slate-900 dark:text-white">
            {goalsAndStreak.thisMonthKm.toFixed(1)}{' '}
            <span className="text-xs font-normal text-slate-500">
              / {monthlyGoalKm > 0 ? `${monthlyGoalKm} km` : '--'}
            </span>
          </p>
          <progress
            value={goalsAndStreak.monthPct}
            max={100}
            className="w-full h-2 rounded-full overflow-hidden [&::-webkit-progress-bar]:bg-slate-200 dark:[&::-webkit-progress-bar]:bg-slate-700 [&::-webkit-progress-value]:bg-emerald-500 [&::-moz-progress-bar]:bg-emerald-500"
          />
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {monthlyGoalKm <= 0
              ? 'Tocá "Editar metas" para fijar un objetivo'
              : goalsAndStreak.thisMonthKm >= monthlyGoalKm
                ? '¡Meta mensual cumplida!'
                : `Faltan ${(monthlyGoalKm - goalsAndStreak.thisMonthKm).toFixed(1)} km este mes`}
          </p>
        </div>
      </div>
    </div>
  );

  if (rides.length === 0) {
    return (
      <div className="space-y-5">
        {goalsCard}
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center space-y-2">
          <BarChart3 className="w-8 h-8 mx-auto text-slate-400" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
            Todavía no hay estadísticas
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
            Guardá tu primer recorrido desde el Odómetro para ver tus kilómetros acumulados, gráficos y récords personales.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {goalsCard}
      {/* Period Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Resumen de rendimiento
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {summary.count} {summary.count === 1 ? 'salida registrada' : 'salidas registradas'} en el período
          </p>
        </div>
        <div className="inline-flex items-center rounded-xl bg-slate-200/80 dark:bg-slate-800 p-1">
          {(
            [
              { id: 'week', label: 'Semana' },
              { id: 'month', label: 'Mes' },
              { id: 'year', label: 'Año' },
              { id: 'all', label: 'Todo' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setPeriod(opt.id)}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                period === opt.id
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Aggregate KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Kilómetros</p>
          <p className="mt-1 font-mono tabular-nums text-2xl font-extrabold text-orange-600 dark:text-orange-400">
            {formatDistanceKm(summary.totalDistanceM)}
            <span className="text-xs font-semibold ml-1 text-slate-500">km</span>
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Tiempo pedaleando</p>
          <p className="mt-1 font-mono tabular-nums text-xl font-extrabold text-slate-900 dark:text-white">
            {formatDuration(summary.totalMovingSec)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Desnivel positivo</p>
          <p className="mt-1 font-mono tabular-nums text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
            +{summary.totalGainM}
            <span className="text-xs font-semibold ml-1 text-slate-500">m</span>
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Vel. promedio</p>
          <p className="mt-1 font-mono tabular-nums text-2xl font-extrabold text-sky-600 dark:text-sky-400">
            {summary.avgSpeed.toFixed(1)}
            <span className="text-xs font-semibold ml-1 text-slate-500">km/h</span>
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 col-span-2 sm:col-span-1">
          <p className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
            <Flame className="w-3.5 h-3.5 text-amber-500" />
            Calorías est.
          </p>
          <p className="mt-1 font-mono tabular-nums text-2xl font-extrabold text-amber-600 dark:text-amber-400">
            {summary.totalCalories.toLocaleString('es-AR')}
            <span className="text-xs font-semibold ml-1 text-slate-500">kcal</span>
          </p>
        </div>
      </div>

      {/* SVG Distance Bar Chart */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
            <BarChart3 className="w-4 h-4 text-sky-500" />
            Kilómetros por tramo
          </p>
          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Máx: {maxBarKm.toFixed(1)} km
          </span>
        </div>

        <svg
          viewBox="0 0 600 180"
          className="w-full h-44"
          role="img"
          aria-label="Gráfico de kilómetros recorridos"
        >
          <line
            x1="12"
            y1="146"
            x2="588"
            y2="146"
            className="stroke-slate-200 dark:stroke-slate-800"
            strokeWidth="1.5"
          />
          {chartBars.map((bar, idx) => {
            const count = chartBars.length;
            const slotW = 568 / count;
            const barW = Math.min(44, slotW * 0.58);
            const x = 16 + idx * slotW + (slotW - barW) / 2;
            const h = bar.km > 0 ? Math.max(8, (bar.km / maxBarKm) * 116) : 3;
            const y = 146 - h;
            return (
              <g key={`${bar.label}-${idx}`}>
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={h}
                  rx="6"
                  className={
                    bar.km > 0
                      ? 'fill-sky-500 dark:fill-sky-400'
                      : 'fill-slate-200 dark:fill-slate-800'
                  }
                />
                {bar.km > 0 && (
                  <text
                    x={x + barW / 2}
                    y={y - 6}
                    textAnchor="middle"
                    className="fill-slate-700 dark:fill-slate-300 text-[11px] font-mono font-bold"
                  >
                    {bar.km >= 100 ? Math.round(bar.km) : bar.km.toFixed(1)}
                  </text>
                )}
                <text
                  x={x + barW / 2}
                  y="168"
                  textAnchor="middle"
                  className="fill-slate-500 dark:fill-slate-400 text-[11px] font-semibold"
                >
                  {bar.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Personal Records Grid */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white inline-flex items-center gap-2">
            <Award className="w-5 h-5 text-amber-500" />
            Récords personales históricos
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Tocá un récord para abrir esa salida
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {personalRecords.map((rec) => {
            const Icon = rec.icon;
            return (
              <button
                key={rec.id}
                type="button"
                onClick={() => onJumpToRide(rec.ride.id)}
                className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-400 dark:hover:border-sky-600 p-4 transition-colors space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {rec.label}
                  </span>
                  <Icon className={`w-4 h-4 shrink-0 ${rec.accent}`} />
                </div>
                <p className={`font-mono tabular-nums text-2xl font-extrabold ${rec.accent}`}>
                  {rec.value}
                </p>
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
                  {rec.ride.title}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {new Date(rec.ride.startedAt).toLocaleDateString('es-AR', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}{' '}
                  · {rec.ride.region}
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
