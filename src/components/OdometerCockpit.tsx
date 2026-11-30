import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  Bike,
  Camera,
  Check,
  CornerUpLeft,
  CornerUpRight,
  Droplets,
  Film,
  Flag,
  Home,
  Lightbulb,
  Loader2,
  Lock,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Mountain,
  Navigation,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Route,
  ShieldAlert,
  Square,
  Sunset,
  Trash2,
  Unlock,
  Upload,
  Utensils,
  Volume2,
  Wind,
  Wrench,
  X,
} from 'lucide-react';
import { ARGENTINA_REGIONS, detectProvinceFromCoords } from '../data/argentinaRegions';
import { ODOMETER_METRICS_MAP } from '../data/odometerLayouts';
import { getOdometerThemeName } from '../data/odometerThemes';
import type { LiveGpsState, TrackerStatus } from '../hooks/useRideTracker';
import {
  computeBearingDeg,
  computeRelativeWind,
  estimateCyclingCalories,
  formatDistanceKm,
  formatDuration,
  haversineMeters,
} from '../services/geoMath';
import { getActiveBike, getNormalizedBikes, RIDE_TERRAIN_OPTIONS } from '../services/riderPrefs';
import { formatMinutesSpan, getSolarDaylightStatus } from '../services/solarCalc';
import type {
  BikeGarageConfig,
  GuideNavigationStatus,
  GuideRoute,
  OdometerLayoutConfig,
  OdometerMetricId,
  OdometerThemeId,
  RidePhoto,
  RideReminderBanner,
  RiderPreferences,
  RideTerrainTag,
  TrackPoint,
  TurnDirection,
  WeatherSnapshot,
} from '../types/ride';
import { AltitudeChart } from './AltitudeChart';
import { SosModal } from './SosModal';

interface OdometerCockpitProps {
  status: TrackerStatus;
  gps: LiveGpsState;
  trackPoints: TrackPoint[];
  photos: RidePhoto[];
  elapsedSeconds: number;
  movingSeconds: number;
  distanceMeters: number;
  avgSpeedKmh: number;
  maxSpeedKmh: number;
  elevationGainM: number;
  elevationLossM: number;
  minAltitudeM: number | null;
  maxAltitudeM: number | null;
  currentGradePct: number;
  guideRoute: GuideRoute | null;
  guideStatus: GuideNavigationStatus | null;
  activeReminder: RideReminderBanner | null;
  onDismissReminder: () => void;
  onImportGpxFile: (file: File) => Promise<void>;
  onClearGuideRoute: () => void;
  onOpenRoutePlanner?: () => void;
  onReturnToStart?: () => Promise<void>;
  riderPrefs: RiderPreferences;
  bikeGarage: BikeGarageConfig;
  onSelectActiveBike: (bikeId: string) => void;
  overdueMaintenanceCount: number;
  autoPauseEnabled: boolean;
  onToggleAutoPause: (v: boolean) => void;
  wakeLockActive: boolean;
  onToggleWakeLock: (v: boolean) => void;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onDiscard: () => void;
  onAddPhoto: (file: File, caption: string) => Promise<RidePhoto>;
  onSaveRide: (
    title: string,
    region: string,
    openRecapVideo?: boolean,
    extraMeta?: {
      terrainTag?: RideTerrainTag;
      notes?: string;
      bikeId?: string;
      bikeName?: string;
    }
  ) => Promise<void>;
  weather: WeatherSnapshot | null;
  onOpenWeatherTab: () => void;
  onOpenMapTab: () => void;
  isFullscreen: boolean;
  onSetFullscreen: (v: boolean) => void;
  isDark: boolean;
  odometerTheme: OdometerThemeId;
  odometerLayout: OdometerLayoutConfig;
  totalHistoryDistanceMeters: number;
  onOpenSettings?: () => void;
  onSelectPhoto: (photo: RidePhoto) => void;
}

export const OdometerCockpit: React.FC<OdometerCockpitProps> = ({
  status,
  gps,
  trackPoints,
  photos,
  elapsedSeconds,
  movingSeconds,
  distanceMeters,
  avgSpeedKmh,
  maxSpeedKmh,
  elevationGainM,
  elevationLossM,
  currentGradePct,
  guideRoute,
  guideStatus,
  activeReminder,
  onDismissReminder,
  onImportGpxFile,
  onClearGuideRoute,
  onOpenRoutePlanner,
  onReturnToStart,
  riderPrefs,
  bikeGarage,
  onSelectActiveBike,
  overdueMaintenanceCount,
  autoPauseEnabled,
  onToggleAutoPause,
  wakeLockActive,
  onToggleWakeLock,
  onStart,
  onPause,
  onResume,
  onDiscard,
  onAddPhoto,
  onSaveRide,
  weather,
  onOpenWeatherTab,
  onOpenMapTab,
  isFullscreen,
  onSetFullscreen,
  isDark,
  odometerTheme,
  odometerLayout,
  totalHistoryDistanceMeters,
  onOpenSettings,
  onSelectPhoto,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const gpxInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingPhotoFile, setPendingPhotoFile] = useState<File | null>(null);
  const [photoCaption, setPhotoCaption] = useState('');
  const [savingPhoto, setSavingPhoto] = useState(false);

  const [showSaveModal, setShowSaveModal] = useState(false);
  const [showSosModal, setShowSosModal] = useState(false);
  const [rideTitle, setRideTitle] = useState('');
  const [rideRegion, setRideRegion] = useState('Argentina');
  const [rideTerrainTag, setRideTerrainTag] = useState<RideTerrainTag>('ruta');
  const [rideNotes, setRideNotes] = useState('');
  const [rideBikeId, setRideBikeId] = useState<string>('');
  const [savingRide, setSavingRide] = useState(false);

  const [casioBacklightOverride, setCasioBacklightOverride] = useState<boolean | null>(null);
  const [returningToStart, setReturningToStart] = useState(false);
  const [solarTick, setSolarTick] = useState(0);

  const bikes = useMemo(() => getNormalizedBikes(bikeGarage), [bikeGarage]);
  const activeBike = useMemo(() => getActiveBike(bikeGarage), [bikeGarage]);

  useEffect(() => {
    const id = window.setInterval(() => setSolarTick((t) => t + 1), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Lock body scroll & support Escape to minimize fullscreen odometer
  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !showSaveModal && !pendingPhotoFile && !showSosModal) {
        onSetFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen, onSetFullscreen, pendingPhotoFile, showSaveModal, showSosModal]);

  const handleStartRide = () => {
    onStart();
    onSetFullscreen(true);
  };

  const handleDiscardRide = () => {
    onSetFullscreen(false);
    onDiscard();
  };

  const solarStatus = useMemo(() => {
    const lat = gps.lat ?? -34.6037;
    const lng = gps.lng ?? -58.3816;
    return getSolarDaylightStatus(lat, lng, new Date());
  }, [gps.lat, gps.lng, solarTick]);

  // Live relative headwind / tailwind / crosswind from GPS heading (or recent track bearing) + current weather wind
  const relativeWind = useMemo(() => {
    if (!weather) return null;
    let headingDeg: number | null = null;
    if (
      typeof gps.heading === 'number' &&
      Number.isFinite(gps.heading) &&
      gps.heading >= 0 &&
      gps.speedKmh >= 2.5
    ) {
      headingDeg = gps.heading;
    } else if (trackPoints.length >= 2) {
      const last = trackPoints[trackPoints.length - 1];
      for (let i = trackPoints.length - 2; i >= Math.max(0, trackPoints.length - 12); i--) {
        const prev = trackPoints[i];
        if (haversineMeters(prev.lat, prev.lng, last.lat, last.lng) >= 8) {
          headingDeg = computeBearingDeg(prev.lat, prev.lng, last.lat, last.lng);
          break;
        }
      }
    }
    return computeRelativeWind(headingDeg, weather.windDirectionDeg, weather.windKmh);
  }, [gps.heading, gps.speedKmh, trackPoints, weather]);

  const handleTriggerReturnToStart = async () => {
    if (!onReturnToStart || returningToStart) return;
    setReturningToStart(true);
    try {
      await onReturnToStart();
    } finally {
      setReturningToStart(false);
    }
  };

  const handleOpenSaveModal = () => {
    const first = trackPoints[0];
    const detected =
      first
        ? detectProvinceFromCoords(first.lat, first.lng)
        : gps.lat !== null && gps.lng !== null
          ? detectProvinceFromCoords(gps.lat, gps.lng)
          : 'Argentina';
    const hour = new Date().getHours();
    const moment = hour < 12 ? 'Rodada matutina' : hour < 19 ? 'Rodada de tarde' : 'Rodada nocturna';
    setRideRegion(detected);
    setRideTitle(`${moment} en ${detected}`);
    const defaultTerrain: RideTerrainTag =
      activeBike.type === 'mtb'
        ? 'mtb'
        : activeBike.type === 'gravel'
          ? 'rural'
          : activeBike.type === 'urbana'
            ? 'urbano'
            : 'ruta';
    setRideTerrainTag(defaultTerrain);
    setRideNotes('');
    setRideBikeId(activeBike.id);
    setShowSaveModal(true);
  };

  const handleConfirmPhoto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingPhotoFile) return;
    setSavingPhoto(true);
    try {
      await onAddPhoto(pendingPhotoFile, photoCaption);
      setPendingPhotoFile(null);
      setPhotoCaption('');
    } finally {
      setSavingPhoto(false);
    }
  };

  const handleConfirmSaveRide = async (e: React.FormEvent, openRecapVideo = false) => {
    e.preventDefault();
    setSavingRide(true);
    try {
      const chosenBike = bikes.find((b) => b.id === rideBikeId) || activeBike;
      await onSaveRide(rideTitle, rideRegion, openRecapVideo, {
        terrainTag: rideTerrainTag,
        notes: rideNotes.trim(),
        bikeId: chosenBike.id,
        bikeName: chosenBike.name,
      });
      setShowSaveModal(false);
      onSetFullscreen(false);
    } finally {
      setSavingRide(false);
    }
  };

  const topAlert = weather?.alerts?.[0] || null;
  const provinces = ARGENTINA_REGIONS.filter((r) => r.category === 'province');

  const casioGlow = casioBacklightOverride ?? isDark;
  const isCasio = odometerTheme === 'casio';
  const isNeon = odometerTheme === 'neon';
  const isRally = odometerTheme === 'rally';
  const isTitanium = odometerTheme === 'titanium';

  const cardShellClass = isCasio
    ? 'odo-casio-bezel rounded-2xl border p-4 sm:p-5 text-slate-200'
    : isNeon
      ? 'odo-neon-panel rounded-2xl border p-5 sm:p-6 text-slate-100'
      : isRally
        ? 'rounded-2xl border-2 border-slate-900 dark:border-amber-500/70 bg-amber-50 dark:bg-slate-950 p-5 sm:p-6 text-slate-900 dark:text-slate-100'
        : isTitanium
          ? 'odo-titanium-panel rounded-2xl border p-5 sm:p-6 text-slate-100'
          : 'rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6';

  const fullscreenShellClass = isCasio
    ? 'odo-casio-bezel text-slate-200'
    : isNeon
      ? 'odo-neon-panel text-slate-100'
      : isRally
        ? 'bg-amber-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100'
        : isTitanium
          ? 'odo-titanium-panel text-slate-100'
          : 'bg-[#F6F7F9] dark:bg-[#090E17] text-slate-900 dark:text-slate-100';

  const screenBoxClass = isCasio
    ? `${casioGlow ? 'odo-casio-lcd-glow' : 'odo-casio-lcd'} rounded-xl border border-black/40 p-4 ${isFullscreen ? 'flex-1 flex flex-col justify-center my-3 sm:p-6' : 'mt-3'} font-mono`
    : isFullscreen
      ? 'flex-1 flex flex-col justify-center py-2'
      : '';

  const metaTextClass = isCasio
    ? 'text-slate-300'
    : isNeon
      ? 'text-cyan-300/80'
      : isRally
        ? 'text-amber-900/80 dark:text-amber-300/85'
        : isTitanium
          ? 'text-slate-400'
          : 'text-slate-500 dark:text-slate-400';

  const smallToggleClass = (active: boolean) => {
    if (isCasio) {
      return active
        ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
        : 'border-slate-600 bg-slate-800/70 text-slate-300';
    }
    if (isNeon) {
      return active
        ? 'border-cyan-400/70 bg-cyan-500/15 text-cyan-300'
        : 'border-slate-700 bg-slate-900/70 text-slate-400';
    }
    if (isRally) {
      return active
        ? 'border-orange-600 bg-orange-600/15 text-orange-900 dark:text-amber-300'
        : 'border-amber-300/80 dark:border-slate-700 text-slate-700 dark:text-slate-400';
    }
    if (isTitanium) {
      return active
        ? 'border-lime-400/60 bg-lime-500/15 text-lime-300'
        : 'border-slate-700 bg-slate-900/70 text-slate-400';
    }
    return active
      ? 'border-sky-500/40 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
      : 'border-slate-200 dark:border-slate-700 text-slate-500';
  };

  const heroDividerClass = isCasio
    ? 'border-[#162718]/25'
    : isNeon
      ? 'border-cyan-500/25'
      : isRally
        ? 'border-amber-300/80 dark:border-slate-800'
        : isTitanium
          ? 'border-slate-700/80'
          : 'border-slate-100 dark:border-slate-800';

  const labelClass = isCasio
    ? 'text-[11px] font-bold uppercase tracking-wider text-[#1c321e]'
    : isNeon
      ? 'text-[11px] font-mono uppercase tracking-wider text-cyan-300/75'
      : isRally
        ? 'text-[11px] font-mono font-bold uppercase tracking-wide text-amber-900/80 dark:text-amber-400/80'
        : isTitanium
          ? 'text-[11px] font-mono uppercase tracking-wider text-slate-400'
          : 'text-xs font-semibold text-slate-500 dark:text-slate-400';

  const speedClass = isCasio
    ? 'font-mono text-5xl sm:text-6xl font-black tabular-nums odo-casio-digit'
    : isNeon
      ? 'font-mono text-5xl sm:text-6xl font-extrabold tracking-tight tabular-nums odo-neon-cyan'
      : isRally
        ? 'font-mono text-5xl sm:text-6xl font-black tracking-tight tabular-nums text-slate-950 dark:text-white'
        : isTitanium
          ? 'font-display text-5xl sm:text-6xl font-extrabold tracking-tight tabular-nums text-white'
          : 'font-display text-5xl sm:text-6xl font-extrabold tracking-tight tabular-nums text-slate-900 dark:text-white';

  const distanceClass = isCasio
    ? 'font-mono text-5xl sm:text-6xl font-black tabular-nums odo-casio-digit'
    : isNeon
      ? 'font-mono text-5xl sm:text-6xl font-extrabold tracking-tight tabular-nums odo-neon-pink'
      : isRally
        ? 'font-mono text-5xl sm:text-6xl font-black tracking-tight tabular-nums text-orange-600 dark:text-amber-400'
        : isTitanium
          ? 'font-display text-5xl sm:text-6xl font-extrabold tracking-tight tabular-nums text-lime-400'
          : 'font-display text-5xl sm:text-6xl font-extrabold tracking-tight tabular-nums text-sky-600 dark:text-sky-400';

  const unitClass = isCasio
    ? 'text-xs font-bold uppercase text-[#1c321e]'
    : isNeon
      ? 'text-xs font-mono font-semibold text-cyan-200/70'
      : isRally
        ? 'text-xs font-mono font-bold text-amber-900/70 dark:text-slate-400'
        : isTitanium
          ? 'text-xs font-mono font-semibold text-slate-400'
          : 'text-sm font-semibold text-slate-500 dark:text-slate-400';

  const statLabelClass = isCasio
    ? 'text-[10px] font-bold uppercase tracking-wider text-[#1e3521]'
    : isNeon
      ? 'text-[11px] font-mono text-slate-400'
      : isRally
        ? 'text-[11px] font-mono font-bold uppercase text-amber-900/75 dark:text-slate-400'
        : isTitanium
          ? 'text-[11px] font-mono text-slate-400'
          : 'text-xs text-slate-500 dark:text-slate-400';

  const statValueClass = isCasio
    ? 'mt-0.5 text-lg sm:text-xl font-extrabold font-mono tabular-nums odo-casio-digit'
    : isNeon
      ? 'mt-0.5 text-lg sm:text-xl font-bold font-mono tabular-nums text-white'
      : isRally
        ? 'mt-0.5 text-lg sm:text-xl font-black font-mono tabular-nums text-slate-950 dark:text-white'
        : isTitanium
          ? 'mt-0.5 text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-100'
          : 'mt-0.5 text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white';

  const primaryStartBtnClass = isCasio
    ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
    : isNeon
      ? 'bg-cyan-500 hover:bg-cyan-400 text-slate-950 shadow-[0_0_20px_rgba(34,211,238,0.35)]'
      : isRally
        ? 'bg-orange-600 hover:bg-orange-700 text-white'
        : isTitanium
          ? 'bg-lime-400 hover:bg-lime-300 text-slate-950'
          : 'bg-sky-600 hover:bg-sky-700 text-white';

  const lifetimeMeters =
    (odometerLayout.baseTotalKm || 0) * 1000 + totalHistoryDistanceMeters + distanceMeters;
  const lifetimeKm = lifetimeMeters / 1000;
  const lifetimeKmFormatted =
    lifetimeKm >= 100 ? lifetimeKm.toFixed(1) : lifetimeKm.toFixed(2);

  const liveCalories = estimateCyclingCalories(
    distanceMeters,
    movingSeconds,
    elevationGainM,
    riderPrefs.riderWeightKg,
    activeBike.weightKg || riderPrefs.bikeWeightKg
  );

  const getMetricDisplay = (id: OdometerMetricId): { label: string; value: string; unit: string } => {
    const meta = ODOMETER_METRICS_MAP[id];
    const label = isCasio ? meta.casioLabel : meta.label;
    switch (id) {
      case 'speed':
        return { label, value: gps.speedKmh.toFixed(1), unit: 'km/h' };
      case 'distance':
        return { label, value: formatDistanceKm(distanceMeters), unit: 'km' };
      case 'total_km':
        return { label, value: lifetimeKmFormatted, unit: 'km' };
      case 'avg_speed':
        return { label, value: avgSpeedKmh.toFixed(1), unit: 'km/h' };
      case 'max_speed':
        return { label, value: maxSpeedKmh.toFixed(1), unit: 'km/h' };
      case 'moving_time':
        return { label, value: formatDuration(movingSeconds), unit: '' };
      case 'elapsed_time':
        return { label, value: formatDuration(elapsedSeconds), unit: '' };
      case 'altitude':
        return { label, value: gps.altitudeM !== null ? `${gps.altitudeM} m` : '--', unit: '' };
      case 'elevation':
        return { label, value: `+${elevationGainM} / -${elevationLossM} m`, unit: '' };
      case 'grade':
        return {
          label,
          value: `${currentGradePct > 0 ? `+${currentGradePct}` : currentGradePct}%`,
          unit: '',
        };
      case 'calories':
        return { label, value: `${liveCalories}`, unit: 'kcal' };
    }
  };

  const heroMetrics = odometerLayout.heroMetrics.length > 0 ? odometerLayout.heroMetrics : (['speed'] as OdometerMetricId[]);
  const secondaryMetrics = odometerLayout.secondaryMetrics;
  const isSingleHero = heroMetrics.length === 1;
  const secondaryColsClass =
    secondaryMetrics.length === 1
      ? 'grid-cols-1'
      : secondaryMetrics.length === 2 || secondaryMetrics.length === 4
        ? 'grid-cols-2'
        : 'grid-cols-3';

  return (
    <div className="space-y-5">
      {/* Real-Time Weather Alert Banner */}
      {topAlert && (
        <button
          type="button"
          onClick={onOpenWeatherTab}
          className={`w-full text-left rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
            topAlert.severity === 'danger'
              ? 'border-rose-400/50 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-100'
              : 'border-amber-400/50 bg-amber-50 dark:bg-amber-950/35 text-amber-950 dark:text-amber-100'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <AlertTriangle className="w-5 h-5 shrink-0 text-orange-600 dark:text-orange-400" />
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold truncate">
                {topAlert.title} · {topAlert.valueLabel}
              </p>
              <p className="text-xs opacity-85 truncate">{topAlert.detail}</p>
            </div>
          </div>
          <span className="text-xs font-semibold underline shrink-0">Ver clima</span>
        </button>
      )}

      {/* Hydration / Nutrition Timed Reminder Banner */}
      {activeReminder && (
        <div
          className={`w-full rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 shadow-sm ${
            activeReminder.kind === 'hydration'
              ? 'border-sky-400/60 bg-sky-50 dark:bg-sky-950/45 text-sky-950 dark:text-sky-100'
              : 'border-amber-400/60 bg-amber-50 dark:bg-amber-950/45 text-amber-950 dark:text-amber-100'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            {activeReminder.kind === 'hydration' ? (
              <Droplets className="w-5 h-5 shrink-0 text-sky-600 dark:text-sky-400" />
            ) : (
              <Utensils className="w-5 h-5 shrink-0 text-amber-600 dark:text-amber-400" />
            )}
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold truncate">{activeReminder.title}</p>
              <p className="text-xs opacity-85 truncate">{activeReminder.detail}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismissReminder}
            className="min-h-[34px] px-3 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-black/10 dark:border-white/10 text-xs font-bold shrink-0"
          >
            Listo
          </button>
        </div>
      )}

      {/* Sunset / Remaining Daylight Warning Banner (< 60 min before sunset) */}
      {solarStatus && (solarStatus.warningLevel === 'soon' || solarStatus.warningLevel === 'urgent') && (
        <div
          className={`w-full rounded-2xl border px-4 py-2.5 flex items-center justify-between gap-3 ${
            solarStatus.warningLevel === 'urgent'
              ? 'border-orange-500/70 bg-orange-50 dark:bg-orange-950/40 text-orange-950 dark:text-orange-100'
              : 'border-amber-400/55 bg-amber-50/90 dark:bg-amber-950/30 text-amber-950 dark:text-amber-100'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Sunset className="w-4 h-4 shrink-0 text-orange-600 dark:text-orange-400" />
            <p className="text-xs font-bold truncate">
              Quedan {formatMinutesSpan(solarStatus.minutesUntilSunset)} de luz solar · Atardecer a las{' '}
              {solarStatus.sunsetLabel} (prepará tus luces)
            </p>
          </div>
        </div>
      )}

      {/* Overdue Bike Maintenance Banner */}
      {overdueMaintenanceCount > 0 && onOpenSettings && (
        <button
          type="button"
          onClick={onOpenSettings}
          className="w-full text-left rounded-2xl border border-amber-400/50 bg-amber-50 dark:bg-amber-950/30 px-4 py-2.5 flex items-center justify-between gap-3 text-amber-950 dark:text-amber-100 hover:bg-amber-100/70 dark:hover:bg-amber-950/50 transition-colors"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Wrench className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <p className="text-xs font-semibold truncate">
              Mantenimiento pendiente: tenés {overdueMaintenanceCount}{' '}
              {overdueMaintenanceCount === 1 ? 'control vencido' : 'controles vencidos'} en Mi Bici
            </p>
          </div>
          <span className="text-xs font-bold underline shrink-0">Revisar</span>
        </button>
      )}

      {/* GPS Permission or Error Banner */}
      {gps.error && (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
          {gps.error}
        </div>
      )}

      {/* Desktop 2-Column Cockpit / Mobile Stacked Ergonomic Layout (Map lives in dedicated Mapa tab) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Primary Speedometer, Odometer & Controls (expands to edge-to-edge fullscreen when active) */}
        <div
          className={
            isFullscreen
              ? `fixed inset-0 z-[45] h-[100dvh] w-screen overflow-y-auto flex flex-col justify-between px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6 ${fullscreenShellClass}`
              : `lg:col-span-7 flex flex-col justify-between ${cardShellClass}`
          }
        >
          <div className={isFullscreen ? 'flex-1 flex flex-col max-w-4xl w-full mx-auto' : ''}>
            {/* Telemetry Meta Line (Zero-Pill) */}
            <div className={`flex flex-wrap items-center justify-between gap-2 text-xs ${metaTextClass}`}>
              <div className="flex items-center gap-2 font-mono tabular-nums">
                <span
                  className={`inline-block w-2 h-2 rounded-full ${
                    gps.hasLock ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                <span>{gps.hasLock ? `GPS ±${gps.accuracyM ?? '--'} m` : 'Buscando GPS'}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {status === 'recording'
                    ? autoPauseEnabled && gps.hasLock && gps.speedKmh < 1.5
                      ? 'Auto-pausado'
                      : gps.isNativeBackground
                        ? 'Grabando (2do plano)'
                        : 'Grabando'
                    : status === 'paused'
                      ? 'En pausa'
                      : 'Listo'}
                </span>
                {solarStatus && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      title={
                        solarStatus.isDaylight
                          ? `Atardecer ${solarStatus.sunsetLabel} (${solarStatus.remainingLabel})`
                          : `Noche · Próximo amanecer ${solarStatus.sunriseLabel}`
                      }
                      className={`inline-flex items-center gap-1 ${
                        solarStatus.warningLevel === 'urgent'
                          ? 'text-orange-500 font-bold'
                          : solarStatus.warningLevel === 'soon'
                            ? 'text-amber-500 font-semibold'
                            : ''
                      }`}
                    >
                      <Sunset className="w-3.5 h-3.5 shrink-0" />
                      {solarStatus.isDaylight ? `${solarStatus.sunsetLabel} (${solarStatus.remainingLabel})` : solarStatus.remainingLabel}
                    </span>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {isCasio && (
                  <button
                    type="button"
                    onClick={() => setCasioBacklightOverride((prev) => !(prev ?? isDark))}
                    title="Luz trasera EL Casio"
                    aria-label="Luz trasera EL Casio"
                    className={`min-h-[36px] px-2.5 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1 transition-colors whitespace-nowrap ${smallToggleClass(
                      casioGlow
                    )}`}
                  >
                    <Lightbulb className="w-3.5 h-3.5" />
                    Luz
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onToggleAutoPause(!autoPauseEnabled)}
                  className={`min-h-[36px] px-2.5 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap ${smallToggleClass(
                    autoPauseEnabled
                  )}`}
                >
                  Auto-Pausa
                </button>
                <button
                  type="button"
                  onClick={() => void onToggleWakeLock(!wakeLockActive)}
                  title="Mantener pantalla encendida"
                  aria-label="Mantener pantalla encendida"
                  className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border transition-colors ${smallToggleClass(
                    wakeLockActive
                  )}`}
                >
                  {wakeLockActive ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                </button>
                {isFullscreen && (
                  <button
                    type="button"
                    onClick={onOpenMapTab}
                    title="Abrir apartado Mapa en vivo"
                    className={`min-h-[36px] px-2.5 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 transition-colors whitespace-nowrap ${smallToggleClass(
                      true
                    )}`}
                  >
                    <MapIcon className="w-3.5 h-3.5" />
                    Mapa
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowSosModal(true)}
                  title="Botón rápido de auxilio y ubicación GPS"
                  aria-label="Auxilio SOS"
                  className="min-h-[36px] px-2.5 rounded-lg text-[11px] font-extrabold border border-rose-500/70 bg-rose-600 hover:bg-rose-700 text-white inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  SOS
                </button>
                {!isFullscreen && riderPrefs.voiceEnabled && (
                  <span
                    title={`Avisos por voz cada ${riderPrefs.voiceIntervalKm} km`}
                    className={`min-h-[36px] px-2 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1 ${smallToggleClass(
                      true
                    )}`}
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    {riderPrefs.voiceIntervalKm}k
                  </span>
                )}
                {!isFullscreen && onOpenSettings && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    title={`Tema actual: ${getOdometerThemeName(odometerTheme)}. Cambiar aspecto`}
                    aria-label="Cambiar tema del odómetro"
                    className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border transition-colors ${smallToggleClass(
                      false
                    )}`}
                  >
                    <Palette className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onSetFullscreen(!isFullscreen)}
                  title={isFullscreen ? 'Salir de pantalla completa' : 'Ver odómetro en pantalla completa'}
                  aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Ver odómetro en pantalla completa'}
                  className={`min-h-[36px] px-2.5 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1 transition-colors whitespace-nowrap ${smallToggleClass(
                    isFullscreen
                  )}`}
                >
                  {isFullscreen ? (
                    <>
                      <Minimize2 className="w-3.5 h-3.5" />
                      Salir
                    </>
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {/* In-Fullscreen Compact Alerts (Hydration Reminder & Active Turn-by-Turn Guide) */}
            {isFullscreen && activeReminder && (
              <div
                className={`mt-2.5 w-full rounded-xl border px-3 py-2 flex items-center justify-between gap-2.5 ${
                  activeReminder.kind === 'hydration'
                    ? 'border-sky-400/60 bg-sky-500/15 text-sky-900 dark:text-sky-100'
                    : 'border-amber-400/60 bg-amber-500/15 text-amber-900 dark:text-amber-100'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {activeReminder.kind === 'hydration' ? (
                    <Droplets className="w-4 h-4 shrink-0 text-sky-500" />
                  ) : (
                    <Utensils className="w-4 h-4 shrink-0 text-amber-500" />
                  )}
                  <p className="text-xs font-bold truncate">
                    {activeReminder.title} · {activeReminder.detail}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onDismissReminder}
                  className="min-h-[32px] px-2.5 rounded-lg bg-white/85 dark:bg-slate-900/80 text-slate-900 dark:text-white text-xs font-bold shrink-0"
                >
                  Listo
                </button>
              </div>
            )}

            {isFullscreen && guideRoute && (
              <div
                className={`mt-2.5 flex items-center gap-2.5 rounded-xl border px-3 py-2 text-xs ${
                  guideStatus?.isOffRoute
                    ? 'border-rose-500/70 bg-rose-600/20 text-rose-100'
                    : 'border-violet-500/50 bg-violet-600/15 text-violet-950 dark:text-violet-100'
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    guideStatus?.isOffRoute ? 'bg-rose-600 text-white' : 'bg-violet-600 text-white'
                  }`}
                >
                  {guideStatus?.isOffRoute ? (
                    <AlertTriangle className="w-4 h-4" />
                  ) : guideStatus?.nextTurn ? (
                    (() => {
                      const dir: TurnDirection = guideStatus.nextTurn.direction;
                      if (dir === 'left' || dir === 'slight_left' || dir === 'sharp_left') {
                        return <CornerUpLeft className="w-4 h-4" />;
                      }
                      if (dir === 'right' || dir === 'slight_right' || dir === 'sharp_right') {
                        return <CornerUpRight className="w-4 h-4" />;
                      }
                      if (dir === 'uturn' || dir === 'roundabout') {
                        return <RotateCcw className="w-4 h-4" />;
                      }
                      if (dir === 'arrive') {
                        return <Flag className="w-4 h-4" />;
                      }
                      return <ArrowUp className="w-4 h-4" />;
                    })()
                  ) : (
                    <Navigation className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  {guideStatus?.isOffRoute ? (
                    <p className="font-bold truncate">
                      Fuera de ruta ({guideStatus.offRouteMeters} m) · Volvé al trazo
                    </p>
                  ) : guideStatus?.nextTurn ? (
                    <p className="font-bold truncate">
                      {guideStatus.nextTurn.distanceMeters >= 1000
                        ? `En ${(guideStatus.nextTurn.distanceMeters / 1000).toFixed(1)} km`
                        : guideStatus.nextTurn.distanceMeters <= 30
                          ? 'Ahora'
                          : `En ${Math.round(guideStatus.nextTurn.distanceMeters / 10) * 10} m`}{' '}
                      · {guideStatus.nextTurn.instruction}
                    </p>
                  ) : (
                    <p className="font-bold truncate">Guía: {guideRoute.name}</p>
                  )}
                  <p className="text-[11px] font-mono tabular-nums truncate opacity-85">
                    {guideStatus
                      ? `Faltan ${formatDistanceKm(guideStatus.remainingMeters)} km (${guideStatus.progressPct}%)`
                      : `Total ${formatDistanceKm(guideRoute.totalDistanceMeters)} km`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenMapTab}
                  className="min-h-[32px] px-2.5 rounded-lg bg-violet-600 text-white text-[11px] font-bold shrink-0"
                >
                  Mapa
                </button>
              </div>
            )}

            {/* Live Wind Relative Indicator & Active Bike Quick Selector */}
            {(relativeWind || bikes.length > 1) && (
              <div
                className={`mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                  isCasio ? 'text-slate-200' : metaTextClass
                }`}
              >
                {relativeWind && (
                  <button
                    type="button"
                    onClick={() => {
                      if (isFullscreen) onSetFullscreen(false);
                      onOpenWeatherTab();
                    }}
                    title={`Viento ${relativeWind.windKmh} km/h desde el ${relativeWind.fromCardinal}. Tocá para ver pronóstico completo.`}
                    className={`min-h-[30px] px-2.5 py-1 rounded-lg border inline-flex items-center gap-2 font-semibold transition-colors ${
                      relativeWind.status === 'headwind'
                        ? 'border-rose-500/45 bg-rose-500/12 text-rose-600 dark:text-rose-300'
                        : relativeWind.status === 'tailwind'
                          ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                          : relativeWind.status === 'crosswind'
                            ? 'border-amber-500/45 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                            : smallToggleClass(false)
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full bg-current/15 flex items-center justify-center shrink-0"
                      aria-hidden="true"
                    >
                      <svg
                        viewBox="0 0 16 16"
                        className="w-3 h-3 transition-transform duration-300"
                        style={{ transform: `rotate(${relativeWind.arrowRotationDeg}deg)` }}
                      >
                        <path
                          d="M8 2 L12.2 12 L8 9.6 L3.8 12 Z"
                          fill="currentColor"
                        />
                      </svg>
                    </span>
                    <Wind className="w-3.5 h-3.5 shrink-0 opacity-80" />
                    <span className="font-mono tabular-nums">
                      {relativeWind.label} · {relativeWind.windKmh} km/h
                    </span>
                  </button>
                )}

                {bikes.length > 1 && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold">
                    <Bike className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                    <select
                      aria-label="Bicicleta activa"
                      value={activeBike.id}
                      onChange={(e) => onSelectActiveBike(e.target.value)}
                      className={`min-h-[30px] px-2 rounded-lg border text-[11px] font-semibold ${
                        isCasio || isNeon || isTitanium
                          ? 'border-slate-600 bg-slate-800 text-slate-100'
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      {bikes.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            )}

            {isCasio && (
              <div className="mt-2.5 flex items-center justify-between text-[10px] font-mono uppercase tracking-widest text-slate-400 px-1">
                <span>MAXBIKE CHRONO · WATER RESIST</span>
                <span>ILLUMINATOR</span>
              </div>
            )}

            {/* Display Screen Container (Casio LCD screen or seamless panel) */}
            <div className={screenBoxClass}>
              {/* Dominant Hero Readout (1 or 2 user-configured primary metrics) */}
              <div
                className={`${isCasio || isFullscreen ? '' : 'mt-5'} grid ${
                  isSingleHero
                    ? 'grid-cols-1'
                    : isFullscreen
                      ? 'grid-cols-1 sm:grid-cols-2'
                      : 'grid-cols-2'
                } ${isFullscreen ? 'gap-6 sm:gap-8 pb-6' : 'gap-4 pb-5'} ${
                  secondaryMetrics.length > 0 ? `border-b ${heroDividerClass}` : ''
                }`}
              >
                {heroMetrics.map((metricId, idx) => {
                  const metric = getMetricDisplay(metricId);
                  const baseHeroClass = idx === 0 ? speedClass : distanceClass;
                  const sizedHeroClass = isFullscreen
                    ? isSingleHero
                      ? baseHeroClass.replace('text-5xl sm:text-6xl', 'text-[5.5rem] sm:text-8xl lg:text-9xl leading-none')
                      : baseHeroClass.replace('text-5xl sm:text-6xl', 'text-[4.25rem] sm:text-7xl lg:text-8xl leading-none')
                    : isSingleHero
                      ? baseHeroClass.replace('text-5xl sm:text-6xl', 'text-6xl sm:text-7xl')
                      : baseHeroClass;
                  return (
                    <div key={metricId} className={isFullscreen ? 'flex flex-col justify-center' : ''}>
                      <p className={isFullscreen ? `${labelClass} text-xs sm:text-sm` : labelClass}>
                        {metric.label}
                      </p>
                      <div className="mt-1.5 flex items-baseline gap-2 flex-wrap">
                        <span className={sizedHeroClass}>{metric.value}</span>
                        {metric.unit && (
                          <span className={isFullscreen ? `${unitClass} text-base sm:text-xl` : unitClass}>
                            {metric.unit}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Secondary Telemetry Grid (Ordered & Customized by User) */}
              {secondaryMetrics.length > 0 && (
                <div
                  className={`${
                    isFullscreen ? 'mt-6 gap-y-5 gap-x-4' : 'mt-4 gap-y-4 gap-x-3'
                  } grid ${secondaryColsClass}`}
                >
                  {secondaryMetrics.map((metricId) => {
                    const metric = getMetricDisplay(metricId);
                    const isCompactText = metricId === 'elevation';
                    const valueSizeClass = isFullscreen
                      ? statValueClass.replace(
                          'text-lg sm:text-xl',
                          isCompactText ? 'text-xl sm:text-2xl' : 'text-2xl sm:text-3xl'
                        )
                      : `${statValueClass} ${isCompactText ? 'text-base sm:text-lg' : ''}`;
                    return (
                      <div key={metricId} className="min-w-0">
                        <p className={`${statLabelClass} flex items-center gap-1 truncate`}>
                          {metricId === 'altitude' && (
                            <Mountain
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isCasio
                                  ? 'text-[#132115]'
                                  : isNeon
                                    ? 'text-cyan-400'
                                    : isRally
                                      ? 'text-orange-600 dark:text-amber-400'
                                      : isTitanium
                                        ? 'text-lime-400'
                                        : 'text-sky-600 dark:text-sky-400'
                              }`}
                            />
                          )}
                          <span className="truncate">{metric.label}</span>
                        </p>
                        <p className={`${valueSizeClass} truncate`}>
                          {metric.value}
                          {metric.unit ? (
                            <>
                              {' '}
                              <span
                                className={`text-[11px] sm:text-xs font-normal ${
                                  isCasio ? 'text-[#1c321e]' : 'opacity-65'
                                }`}
                              >
                                {metric.unit}
                              </span>
                            </>
                          ) : null}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* In-Ride Captured Photos & Videos Strip */}
            {photos.length > 0 && (
              <div className={`${isFullscreen ? 'mt-3 pt-3' : 'mt-5 pt-4'} border-t ${heroDividerClass}`}>
                <p
                  className={`text-xs font-semibold mb-2 ${
                    isCasio || isNeon || isTitanium ? 'text-slate-200' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Fotos y videos geolocalizados ({photos.length})
                </p>
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {photos.map((photo) => (
                    <button
                      key={photo.id}
                      type="button"
                      onClick={() => onSelectPhoto(photo)}
                      className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden border border-slate-500/40 shrink-0"
                    >
                      <img
                        src={photo.dataUrl}
                        alt={photo.caption || 'Recuerdo en ruta'}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      {photo.mediaType === 'video' && (
                        <span className="absolute inset-0 flex items-center justify-center bg-black/35">
                          <Play className="w-5 h-5 text-white fill-white" />
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Primary Ergonomic Thumb-Zone Ride Controls */}
          <div
            className={`${
              isFullscreen ? 'mt-3 pt-4 max-w-4xl w-full mx-auto' : 'mt-6 pt-5'
            } border-t ${heroDividerClass} space-y-2.5`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  setPendingPhotoFile(file);
                }
                e.target.value = '';
              }}
            />

            {status === 'idle' ? (
              <button
                type="button"
                onClick={handleStartRide}
                className={`w-full ${
                  isFullscreen ? 'min-h-[58px] text-lg' : 'min-h-[52px] text-base'
                } rounded-2xl ${primaryStartBtnClass} font-display font-bold flex items-center justify-center gap-2.5 shadow-sm active:scale-[0.99] transition-all`}
              >
                <Play className="w-5 h-5 fill-current" />
                Iniciar recorrido GPS
              </button>
            ) : (
              <div className="grid grid-cols-12 gap-2.5">
                {status === 'recording' ? (
                  <button
                    type="button"
                    onClick={onPause}
                    className={`col-span-5 ${
                      isFullscreen ? 'min-h-[56px] text-base' : 'min-h-[50px] text-sm'
                    } rounded-2xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold flex items-center justify-center gap-2 transition-colors`}
                  >
                    <Pause className="w-4 h-4 fill-current" />
                    Pausar
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onResume}
                    className={`col-span-5 ${
                      isFullscreen ? 'min-h-[56px] text-base' : 'min-h-[50px] text-sm'
                    } rounded-2xl ${primaryStartBtnClass} font-bold flex items-center justify-center gap-2 transition-colors`}
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Reanudar
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={`col-span-3 ${
                    isFullscreen ? 'min-h-[56px]' : 'min-h-[50px]'
                  } rounded-2xl border font-semibold text-xs flex flex-col items-center justify-center gap-0.5 transition-colors ${
                    isCasio || isNeon || isTitanium
                      ? 'border-slate-600 bg-slate-800/90 text-slate-100 hover:bg-slate-700'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <Camera className="w-4 h-4 text-orange-500" />
                  <span>Foto/Vid</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenSaveModal}
                  className={`col-span-4 ${
                    isFullscreen ? 'min-h-[56px] text-base' : 'min-h-[50px] text-sm'
                  } rounded-2xl bg-orange-600 hover:bg-orange-700 text-white font-bold flex items-center justify-center gap-1.5 transition-colors`}
                >
                  <Square className="w-4 h-4 fill-current" />
                  Finalizar
                </button>
              </div>
            )}

            {status !== 'idle' && (
              <div className={`flex flex-wrap items-center justify-between gap-2 text-xs pt-1 ${metaTextClass}`}>
                <span className="font-mono tabular-nums">
                  Total {formatDuration(elapsedSeconds)} · {trackPoints.length} pts GPS
                </span>
                <div className="flex items-center gap-3">
                  {isFullscreen && !guideRoute && trackPoints.length >= 1 && onReturnToStart && (
                    <button
                      type="button"
                      disabled={returningToStart || gps.lat === null}
                      onClick={() => void handleTriggerReturnToStart()}
                      className="inline-flex items-center gap-1 text-amber-500 hover:underline font-semibold disabled:opacity-45"
                    >
                      {returningToStart ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Home className="w-3.5 h-3.5" />
                      )}
                      Volver al inicio
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleDiscardRide}
                    className="inline-flex items-center gap-1 text-rose-500 hover:underline font-medium"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Descartar
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column (Desktop) / Below (Mobile): Route & Map Shortcuts + Live Elevation Profile */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <input
              ref={gpxInputRef}
              type="file"
              accept=".gpx,application/gpx+xml,application/xml,text/xml"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onImportGpxFile(f);
                e.target.value = '';
              }}
            />

            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Mapa y navegación GPS</h2>
              <button
                type="button"
                onClick={onOpenMapTab}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <MapIcon className="w-4 h-4" />
                Abrir Mapa
              </button>
            </div>

            {guideRoute ? (
              <div
                className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs ${
                  guideStatus?.isOffRoute
                    ? 'border-rose-500/70 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
                    : 'border-violet-500/40 bg-violet-50 dark:bg-violet-950/30 text-violet-900 dark:text-violet-100'
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    guideStatus?.isOffRoute
                      ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                      : 'bg-violet-600 text-white'
                  }`}
                >
                  {guideStatus?.isOffRoute ? (
                    <AlertTriangle className="w-4 h-4" />
                  ) : guideStatus?.nextTurn ? (
                    (() => {
                      const dir: TurnDirection = guideStatus.nextTurn.direction;
                      if (dir === 'left' || dir === 'slight_left' || dir === 'sharp_left') {
                        return <CornerUpLeft className="w-4 h-4" />;
                      }
                      if (dir === 'right' || dir === 'slight_right' || dir === 'sharp_right') {
                        return <CornerUpRight className="w-4 h-4" />;
                      }
                      if (dir === 'uturn' || dir === 'roundabout') {
                        return <RotateCcw className="w-4 h-4" />;
                      }
                      if (dir === 'arrive') {
                        return <Flag className="w-4 h-4" />;
                      }
                      return <ArrowUp className="w-4 h-4" />;
                    })()
                  ) : (
                    <Navigation className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  {guideStatus?.isOffRoute ? (
                    <>
                      <p className="font-bold truncate">
                        Fuera de ruta ({guideStatus.offRouteMeters} m) · Volvé al trazo
                      </p>
                      <p className="text-[11px] font-mono tabular-nums truncate opacity-85">
                        {guideRoute.name} · Faltan {formatDistanceKm(guideStatus.remainingMeters)} km
                      </p>
                    </>
                  ) : guideStatus?.nextTurn ? (
                    <>
                      <p className="font-bold truncate">
                        {guideStatus.nextTurn.distanceMeters >= 1000
                          ? `En ${(guideStatus.nextTurn.distanceMeters / 1000).toFixed(1)} km`
                          : guideStatus.nextTurn.distanceMeters <= 30
                            ? 'Ahora'
                            : `En ${Math.round(guideStatus.nextTurn.distanceMeters / 10) * 10} m`}{' '}
                        · {guideStatus.nextTurn.instruction}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums truncate opacity-85">
                        {guideRoute.name} · Faltan {formatDistanceKm(guideStatus.remainingMeters)} km ({guideStatus.progressPct}%)
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-bold truncate">Guía: {guideRoute.name}</p>
                      <p className="text-[11px] font-mono tabular-nums truncate opacity-85">
                        {guideStatus
                          ? `En ruta · Faltan ${formatDistanceKm(guideStatus.remainingMeters)} km (${guideStatus.progressPct}%)`
                          : `Total ${formatDistanceKm(guideRoute.totalDistanceMeters)} km`}
                      </p>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onClearGuideRoute}
                  aria-label="Quitar ruta guía"
                  className="min-h-[32px] min-w-[32px] rounded-lg hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                El mapa en vivo, tus recorridos y el trazado de rutas están en la pestaña Mapa para que el odómetro se vea despejado.
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {status !== 'idle' && !guideRoute && trackPoints.length >= 1 && onReturnToStart && (
                <button
                  type="button"
                  disabled={returningToStart || gps.lat === null}
                  onClick={() => void handleTriggerReturnToStart()}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45 whitespace-nowrap"
                >
                  {returningToStart ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Home className="w-3.5 h-3.5" />
                  )}
                  Volver al inicio
                </button>
              )}
              {onOpenRoutePlanner && (
                <button
                  type="button"
                  onClick={onOpenRoutePlanner}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Route className="w-3.5 h-3.5" />
                  Planificar ruta
                </button>
              )}
              <button
                type="button"
                onClick={() => gpxInputRef.current?.click()}
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                Cargar GPX
              </button>
            </div>
          </div>

          <AltitudeChart
            trackPoints={trackPoints}
            photos={photos}
            onSelectPhoto={onSelectPhoto}
          />
        </div>
      </div>

      {/* Add Photo or Video Caption Modal */}
      {pendingPhotoFile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <form
            onSubmit={handleConfirmPhoto}
            className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-xl"
          >
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              {pendingPhotoFile.type.startsWith('video/')
                ? 'Adjuntar video geolocalizado'
                : 'Adjuntar foto geolocalizada'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {gps.lat !== null && gps.lng !== null
                ? `Ubicación: ${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)} · Altitud ${gps.altitudeM ?? 0} m`
                : 'Se guardará con las últimas coordenadas GPS disponibles'}
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Nota o referencia del camino (opcional)
              </label>
              <input
                type="text"
                maxLength={240}
                value={photoCaption}
                onChange={(e) => setPhotoCaption(e.target.value)}
                placeholder="Ej. Mirador del abra, cruce ruta 40..."
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setPendingPhotoFile(null);
                  setPhotoCaption('');
                }}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingPhoto}
                className="flex-1 min-h-[44px] rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold disabled:opacity-50"
              >
                {savingPhoto ? 'Procesando...' : 'Guardar en ruta'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Save Finished Ride Modal */}
      {showSaveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <form
            onSubmit={handleConfirmSaveRide}
            className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-xl"
          >
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">Guardar recorrido</h3>
            <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 dark:bg-slate-800 p-3 text-center font-mono tabular-nums">
              <div>
                <p className="text-[11px] text-slate-500">Distancia</p>
                <p className="text-sm font-bold text-slate-900 dark:text-white">{formatDistanceKm(distanceMeters)} km</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Desnivel +</p>
                <p className="text-sm font-bold text-slate-900 dark:text-white">+{elevationGainM} m</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Fotos</p>
                <p className="text-sm font-bold text-slate-900 dark:text-white">{photos.length}</p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nombre de la ruta
              </label>
              <input
                type="text"
                required
                maxLength={160}
                value={rideTitle}
                onChange={(e) => setRideTitle(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Provincia / Región
              </label>
              <select
                value={rideRegion}
                onChange={(e) => setRideRegion(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              >
                <option value="Argentina">Argentina</option>
                {provinces.map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Tipo de salida / terreno
              </span>
              <div className="grid grid-cols-4 gap-1.5">
                {RIDE_TERRAIN_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRideTerrainTag(opt.id)}
                    className={`min-h-[38px] px-2 rounded-xl border text-xs font-semibold transition-colors ${
                      rideTerrainTag === opt.id
                        ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {bikes.length > 1 && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Bicicleta usada
                </label>
                <select
                  value={rideBikeId || activeBike.id}
                  onChange={(e) => setRideBikeId(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                >
                  {bikes.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Notas de la salida (opcional)
              </label>
              <textarea
                rows={2}
                maxLength={500}
                value={rideNotes}
                onChange={(e) => setRideNotes(e.target.value)}
                placeholder="Ej. Ripio firme, viento en contra al regreso, salí con amigos..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white resize-none"
              />
            </div>

            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                disabled={savingRide || !rideTitle.trim()}
                onClick={(ev) => void handleConfirmSaveRide(ev, true)}
                className="w-full min-h-[46px] rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Film className="w-4 h-4" />
                {savingRide ? 'Guardando...' : 'Guardar y crear video 3D'}
              </button>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowSaveModal(false)}
                  className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200"
                >
                  Seguir grabando
                </button>
                <button
                  type="submit"
                  disabled={savingRide}
                  className="flex-1 min-h-[44px] rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <Check className="w-4 h-4" />
                  {savingRide ? 'Guardando...' : 'Solo guardar'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Emergency SOS Quick-Send Modal */}
      {showSosModal && (
        <SosModal
          gps={gps}
          riderPrefs={riderPrefs}
          onOpenSettings={() => onOpenSettings?.()}
          onClose={() => setShowSosModal(false)}
        />
      )}
    </div>
  );
};
