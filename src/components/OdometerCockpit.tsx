import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Lightbulb,
  Lock,
  Mountain,
  Palette,
  Pause,
  Play,
  Square,
  Trash2,
  Unlock,
} from 'lucide-react';
import { ARGENTINA_REGIONS, detectProvinceFromCoords } from '../data/argentinaRegions';
import { ODOMETER_METRICS_MAP } from '../data/odometerLayouts';
import { getOdometerThemeName } from '../data/odometerThemes';
import type { LiveGpsState, TrackerStatus } from '../hooks/useRideTracker';
import { formatDistanceKm, formatDuration } from '../services/geoMath';
import type {
  MapLayerStyle,
  OdometerLayoutConfig,
  OdometerMetricId,
  OdometerThemeId,
  RidePhoto,
  TrackPoint,
  WeatherSnapshot,
} from '../types/ride';
import { AltitudeChart } from './AltitudeChart';
import { VectorOfflineMap } from './VectorOfflineMap';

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
  autoPauseEnabled: boolean;
  onToggleAutoPause: (v: boolean) => void;
  wakeLockActive: boolean;
  onToggleWakeLock: (v: boolean) => void;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onDiscard: () => void;
  onAddPhoto: (file: File, caption: string) => Promise<RidePhoto>;
  onSaveRide: (title: string, region: string) => Promise<void>;
  weather: WeatherSnapshot | null;
  onOpenWeatherTab: () => void;
  isDark: boolean;
  offlineOnlyMode: boolean;
  layerStyle: MapLayerStyle;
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
  isDark,
  offlineOnlyMode,
  layerStyle,
  odometerTheme,
  odometerLayout,
  totalHistoryDistanceMeters,
  onOpenSettings,
  onSelectPhoto,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingPhotoFile, setPendingPhotoFile] = useState<File | null>(null);
  const [photoCaption, setPhotoCaption] = useState('');
  const [savingPhoto, setSavingPhoto] = useState(false);

  const [showSaveModal, setShowSaveModal] = useState(false);
  const [rideTitle, setRideTitle] = useState('');
  const [rideRegion, setRideRegion] = useState('Argentina');
  const [savingRide, setSavingRide] = useState(false);

  const [hoverPoint, setHoverPoint] = useState<TrackPoint | null>(null);
  const [casioBacklightOverride, setCasioBacklightOverride] = useState<boolean | null>(null);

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

  const handleConfirmSaveRide = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRide(true);
    try {
      await onSaveRide(rideTitle, rideRegion);
      setShowSaveModal(false);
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

  const screenBoxClass = isCasio
    ? `${casioGlow ? 'odo-casio-lcd-glow' : 'odo-casio-lcd'} rounded-xl border border-black/40 p-4 mt-3 font-mono`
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

      {/* GPS Permission or Error Banner */}
      {gps.error && (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
          {gps.error}
        </div>
      )}

      {/* Desktop 2-Column Cockpit / Mobile Stacked Ergonomic Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Primary Speedometer, Odometer & Controls */}
        <div className={`lg:col-span-5 flex flex-col justify-between ${cardShellClass}`}>
          <div>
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
              </div>

              <div className="flex items-center gap-1.5">
                {isCasio && (
                  <button
                    type="button"
                    onClick={() => setCasioBacklightOverride((prev) => !(prev ?? isDark))}
                    title="Luz trasera EL Casio"
                    aria-label="Luz trasera EL Casio"
                    className={`min-h-[34px] px-2 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1 transition-colors ${smallToggleClass(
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
                  className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-semibold border transition-colors ${smallToggleClass(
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
                  className={`min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border transition-colors ${smallToggleClass(
                    wakeLockActive
                  )}`}
                >
                  {wakeLockActive ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                </button>
                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    title={`Tema actual: ${getOdometerThemeName(odometerTheme)}. Cambiar aspecto`}
                    aria-label="Cambiar tema del odómetro"
                    className={`min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border transition-colors ${smallToggleClass(
                      false
                    )}`}
                  >
                    <Palette className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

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
                className={`${isCasio ? '' : 'mt-5'} grid ${
                  isSingleHero ? 'grid-cols-1' : 'grid-cols-2'
                } gap-4 pb-5 ${secondaryMetrics.length > 0 ? `border-b ${heroDividerClass}` : ''}`}
              >
                {heroMetrics.map((metricId, idx) => {
                  const metric = getMetricDisplay(metricId);
                  const baseHeroClass = idx === 0 ? speedClass : distanceClass;
                  const sizedHeroClass = isSingleHero
                    ? baseHeroClass.replace('text-5xl sm:text-6xl', 'text-6xl sm:text-7xl')
                    : baseHeroClass;
                  return (
                    <div key={metricId}>
                      <p className={labelClass}>{metric.label}</p>
                      <div className="mt-1 flex items-baseline gap-1.5 flex-wrap">
                        <span className={sizedHeroClass}>{metric.value}</span>
                        {metric.unit && <span className={unitClass}>{metric.unit}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Secondary Telemetry Grid (Ordered & Customized by User) */}
              {secondaryMetrics.length > 0 && (
                <div className={`mt-4 grid ${secondaryColsClass} gap-y-4 gap-x-3`}>
                  {secondaryMetrics.map((metricId) => {
                    const metric = getMetricDisplay(metricId);
                    const isCompactText = metricId === 'elevation';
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
                        <p
                          className={`${statValueClass} ${
                            isCompactText ? 'text-base sm:text-lg' : ''
                          } truncate`}
                        >
                          {metric.value}
                          {metric.unit ? (
                            <>
                              {' '}
                              <span
                                className={`text-[11px] font-normal ${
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
              <div className={`mt-5 pt-4 border-t ${heroDividerClass}`}>
                <p className={`text-xs font-semibold mb-2 ${isCasio || isNeon || isTitanium ? 'text-slate-200' : 'text-slate-600 dark:text-slate-300'}`}>
                  Fotos y videos geolocalizados ({photos.length})
                </p>
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {photos.map((photo) => (
                    <button
                      key={photo.id}
                      type="button"
                      onClick={() => onSelectPhoto(photo)}
                      className="relative w-16 h-16 rounded-xl overflow-hidden border border-slate-500/40 shrink-0"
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
          <div className={`mt-6 pt-5 border-t ${heroDividerClass} space-y-2.5`}>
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
                onClick={onStart}
                className={`w-full min-h-[52px] rounded-2xl ${primaryStartBtnClass} font-display text-base font-bold flex items-center justify-center gap-2.5 shadow-sm active:scale-[0.99] transition-all`}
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
                    className="col-span-5 min-h-[50px] rounded-2xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    <Pause className="w-4 h-4 fill-current" />
                    Pausar
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onResume}
                    className={`col-span-5 min-h-[50px] rounded-2xl ${primaryStartBtnClass} font-bold text-sm flex items-center justify-center gap-2 transition-colors`}
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Reanudar
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={`col-span-3 min-h-[50px] rounded-2xl border font-semibold text-xs flex flex-col items-center justify-center gap-0.5 transition-colors ${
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
                  className="col-span-4 min-h-[50px] rounded-2xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-sm flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Square className="w-4 h-4 fill-current" />
                  Finalizar
                </button>
              </div>
            )}

            {status !== 'idle' && (
              <div className={`flex items-center justify-between text-xs pt-1 ${metaTextClass}`}>
                <span className="font-mono tabular-nums">
                  Total {formatDuration(elapsedSeconds)} · {trackPoints.length} pts GPS
                </span>
                <button
                  type="button"
                  onClick={onDiscard}
                  className="inline-flex items-center gap-1 text-rose-500 hover:underline font-medium"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Descartar
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right: Live Map + Elevation Curve */}
        <div className="lg:col-span-7 flex flex-col gap-5">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2">
            <VectorOfflineMap
              layerStyle={layerStyle}
              offlineOnly={offlineOnlyMode}
              isDark={isDark}
              gpsLat={gps.lat}
              gpsLng={gps.lng}
              gpsAccuracyM={gps.accuracyM}
              trackPoints={trackPoints}
              photos={photos}
              highlightPoint={hoverPoint}
              onSelectPhoto={onSelectPhoto}
              className="h-[300px] sm:h-[340px] w-full"
            />
          </div>

          <AltitudeChart
            trackPoints={trackPoints}
            photos={photos}
            onHoverPoint={setHoverPoint}
            onSelectPhoto={onSelectPhoto}
          />
        </div>
      </div>

      {/* Add Photo or Video Caption Modal */}
      {pendingPhotoFile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <form
            onSubmit={handleConfirmPhoto}
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-xl"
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
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-xl"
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

            <div className="flex items-center gap-2.5 pt-2">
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
                {savingRide ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
