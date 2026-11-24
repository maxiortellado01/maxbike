import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Lock,
  Mountain,
  Pause,
  Play,
  Square,
  Trash2,
  Unlock,
} from 'lucide-react';
import { ARGENTINA_REGIONS, detectProvinceFromCoords } from '../data/argentinaRegions';
import type { LiveGpsState, TrackerStatus } from '../hooks/useRideTracker';
import { formatDistanceKm, formatDuration } from '../services/geoMath';
import type { MapLayerStyle, RidePhoto, TrackPoint, WeatherSnapshot } from '../types/ride';
import { AltitudeChart } from './AltitudeChart';
import { LeafletOfflineMap } from './LeafletOfflineMap';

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
        <div className="lg:col-span-5 flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
          <div>
            {/* Telemetry Meta Line (Zero-Pill) */}
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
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
                    ? gps.isNativeBackground
                      ? 'Grabando (2do plano)'
                      : 'Grabando'
                    : status === 'paused'
                      ? 'En pausa'
                      : 'Listo'}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onToggleAutoPause(!autoPauseEnabled)}
                  className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                    autoPauseEnabled
                      ? 'border-sky-500/40 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500'
                  }`}
                >
                  Auto-Pausa
                </button>
                <button
                  type="button"
                  onClick={() => void onToggleWakeLock(!wakeLockActive)}
                  title="Mantener pantalla encendida"
                  aria-label="Mantener pantalla encendida"
                  className={`min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border transition-colors ${
                    wakeLockActive
                      ? 'border-sky-500/40 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500'
                  }`}
                >
                  {wakeLockActive ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {/* Dominant Hero Readout: Speed + Distance */}
            <div className="mt-5 grid grid-cols-2 gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
              <div>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Velocidad actual</p>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="font-display text-5xl sm:text-6xl font-extrabold tracking-tight tabular-nums text-slate-900 dark:text-white">
                    {gps.speedKmh.toFixed(1)}
                  </span>
                  <span className="text-sm font-semibold text-slate-500 dark:text-slate-400">km/h</span>
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Distancia GPS</p>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="font-display text-5xl sm:text-6xl font-extrabold tracking-tight tabular-nums text-sky-600 dark:text-sky-400">
                    {formatDistanceKm(distanceMeters)}
                  </span>
                  <span className="text-sm font-semibold text-slate-500 dark:text-slate-400">km</span>
                </div>
              </div>
            </div>

            {/* Secondary Telemetry Grid (Tabular Numerals) */}
            <div className="mt-5 grid grid-cols-3 gap-y-5 gap-x-3">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Tiempo mov.</p>
                <p className="mt-0.5 text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {formatDuration(movingSeconds)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Vel. promedio</p>
                <p className="mt-0.5 text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {avgSpeedKmh.toFixed(1)} <span className="text-xs font-normal text-slate-500">km/h</span>
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Vel. máxima</p>
                <p className="mt-0.5 text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {maxSpeedKmh.toFixed(1)} <span className="text-xs font-normal text-slate-500">km/h</span>
                </p>
              </div>

              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <Mountain className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  Altitud
                </p>
                <p className="mt-0.5 text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {gps.altitudeM !== null ? `${gps.altitudeM} m` : '--'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Desnivel + / -</p>
                <p className="mt-0.5 text-base sm:text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  +{elevationGainM} / -{elevationLossM} m
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Pendiente</p>
                <p className="mt-0.5 text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {currentGradePct > 0 ? `+${currentGradePct}` : currentGradePct}%
                </p>
              </div>
            </div>

            {/* In-Ride Captured Photos Strip */}
            {photos.length > 0 && (
              <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                  Fotos geolocalizadas ({photos.length})
                </p>
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {photos.map((photo) => (
                    <button
                      key={photo.id}
                      type="button"
                      onClick={() => onSelectPhoto(photo)}
                      className="relative w-16 h-16 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0"
                    >
                      <img
                        src={photo.dataUrl}
                        alt={photo.caption || 'Foto en ruta'}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Primary Ergonomic Thumb-Zone Ride Controls */}
          <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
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
                className="w-full min-h-[52px] rounded-2xl bg-sky-600 hover:bg-sky-700 text-white font-display text-base font-bold flex items-center justify-center gap-2.5 shadow-sm active:scale-[0.99] transition-all"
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
                    className="col-span-5 min-h-[50px] rounded-2xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Reanudar
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="col-span-3 min-h-[50px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold text-xs flex flex-col items-center justify-center gap-0.5 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                >
                  <Camera className="w-4 h-4 text-orange-500" />
                  <span>Foto</span>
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
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-1">
                <span className="font-mono tabular-nums">
                  Total {formatDuration(elapsedSeconds)} · {trackPoints.length} pts GPS
                </span>
                <button
                  type="button"
                  onClick={onDiscard}
                  className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 hover:underline font-medium"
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
            <LeafletOfflineMap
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

      {/* Add Photo Caption Modal */}
      {pendingPhotoFile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <form
            onSubmit={handleConfirmPhoto}
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-xl"
          >
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">Adjuntar foto geolocalizada</h3>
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
                {savingPhoto ? 'Comprimiendo...' : 'Guardar foto'}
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
