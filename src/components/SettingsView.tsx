import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  ArrowUpToLine,
  BatteryCharging,
  Bike,
  Check,
  Cloud,
  Download,
  Droplets,
  EyeOff,
  Flame,
  Image as ImageIcon,
  LayoutGrid,
  Lock,
  Moon,
  Palette,
  PauseCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sun,
  Sunrise,
  Target,
  Trash2,
  Upload,
  Volume2,
  Wrench,
} from 'lucide-react';
import {
  isNativeAppUpdaterSupported,
  type AppUpdateCheckResult,
  type InstalledAppInfo,
} from '../services/appUpdater';
import {
  DEFAULT_ODOMETER_LAYOUT,
  ODOMETER_LAYOUT_PRESETS,
  ODOMETER_METRICS,
  ODOMETER_METRICS_MAP,
} from '../data/odometerLayouts';
import { ODOMETER_THEMES } from '../data/odometerThemes';
import {
  BIKE_TYPE_LABELS,
  computeBikeTotalKm,
  createDefaultBikeProfile,
  getActiveBike,
  getMaintenanceSummaryForComponents,
  getNormalizedBikes,
  syncGarageWithBikes,
} from '../services/riderPrefs';
import { isSpeechSupported, speakTestSample } from '../services/voiceCoach';
import {
  DEFAULT_WALLPAPER_CONFIG,
  WALLPAPER_PRESETS,
  processCustomWallpaperFile,
  resolveWallpaperImageUrl,
  type WallpaperConfig,
} from '../services/wallpaperStore';
import type {
  BikeGarageConfig,
  BikeProfile,
  BikeType,
  OdometerLayoutConfig,
  OdometerMetricId,
  OdometerThemeId,
  Ride,
  RiderPreferences,
  ThemePreference,
} from '../types/ride';

interface SettingsViewProps {
  odometerTheme: OdometerThemeId;
  onChangeOdometerTheme: (theme: OdometerThemeId) => void;
  wallpaper?: WallpaperConfig;
  onChangeWallpaper?: (next: WallpaperConfig, notifyMsg?: string) => void;
  odometerLayout: OdometerLayoutConfig;
  onChangeOdometerLayout: (layout: OdometerLayoutConfig) => void;
  totalHistoryDistanceMeters: number;
  activeRideDistanceMeters: number;
  rides: Ride[];
  riderPrefs: RiderPreferences;
  onChangeRiderPrefs: (next: RiderPreferences) => void;
  bikeGarage: BikeGarageConfig;
  onChangeBikeGarage: (next: BikeGarageConfig) => void;
  themePreference: ThemePreference;
  isDark: boolean;
  solarWindow?: { sunriseLabel: string; sunsetLabel: string } | null;
  onChangeThemePreference: (next: ThemePreference) => void;
  autoPauseEnabled: boolean;
  onToggleAutoPause: (enabled: boolean) => void;
  wakeLockActive: boolean;
  onToggleWakeLock: (enabled: boolean) => void;
  batterySaverMode: boolean;
  onToggleBatterySaver: (enabled: boolean) => void;
  installedAppInfo?: InstalledAppInfo | null;
  availableUpdate?: AppUpdateCheckResult | null;
  checkingUpdate?: boolean;
  onCheckForUpdates?: () => void;
  onOpenUpdateModal?: () => void;
  onBackToOdometer: () => void;
}

const ThemeMiniPreview: React.FC<{ id: OdometerThemeId }> = ({ id }) => {
  if (id === 'casio') {
    return (
      <div className="odo-casio-bezel rounded-xl p-2 border">
        <div className="odo-casio-lcd rounded-lg px-3 py-2.5 font-mono">
          <div className="flex items-center justify-between text-[9px] font-bold text-[#1d3120] uppercase tracking-wider">
            <span>CASIO · GPS</span>
            <span>ALT 124M</span>
          </div>
          <div className="mt-1 flex items-baseline justify-between odo-casio-digit">
            <span className="text-2xl font-extrabold tabular-nums">28.4</span>
            <span className="text-xl font-extrabold tabular-nums">42.8</span>
          </div>
          <div className="flex items-center justify-between text-[9px] font-bold text-[#1d3120] uppercase">
            <span>KM/H</span>
            <span>DIST KM</span>
          </div>
        </div>
      </div>
    );
  }

  if (id === 'neon') {
    return (
      <div className="odo-neon-panel rounded-xl p-3 border">
        <div className="flex items-center justify-between text-[9px] font-mono text-cyan-300/80 uppercase tracking-widest">
          <span>NEON HUD</span>
          <span className="text-pink-400">LIVE GPS</span>
        </div>
        <div className="mt-1.5 flex items-baseline justify-between font-mono">
          <span className="text-2xl font-extrabold tabular-nums odo-neon-cyan">28.4</span>
          <span className="text-xl font-extrabold tabular-nums odo-neon-pink">42.8</span>
        </div>
        <div className="flex items-center justify-between text-[9px] font-mono text-slate-400 uppercase">
          <span>KM/H</span>
          <span>KM TOTAL</span>
        </div>
      </div>
    );
  }

  if (id === 'rally') {
    return (
      <div className="rounded-xl border-2 border-slate-900 dark:border-amber-500/70 bg-amber-50 dark:bg-slate-950 p-3">
        <div className="flex items-center justify-between text-[9px] font-mono font-bold text-amber-700 dark:text-amber-400 uppercase">
          <span>RALLY STAGE</span>
          <span>+310M</span>
        </div>
        <div className="mt-1.5 grid grid-cols-2 gap-2 border-t border-amber-300/60 dark:border-slate-800 pt-1.5 font-mono">
          <div>
            <span className="text-2xl font-black tabular-nums text-slate-950 dark:text-white">28.4</span>
            <p className="text-[9px] font-bold text-slate-600 dark:text-slate-400">VEL KM/H</p>
          </div>
          <div className="border-l border-amber-300/60 dark:border-slate-800 pl-2">
            <span className="text-2xl font-black tabular-nums text-orange-600 dark:text-amber-400">42.8</span>
            <p className="text-[9px] font-bold text-slate-600 dark:text-slate-400">DIST KM</p>
          </div>
        </div>
      </div>
    );
  }

  if (id === 'titanium') {
    return (
      <div className="odo-titanium-panel rounded-xl p-3 border text-white">
        <div className="flex items-center justify-between text-[9px] font-mono text-lime-400/90 uppercase tracking-wider">
          <span>CARBON PRO</span>
          <span>±3M</span>
        </div>
        <div className="mt-1.5 flex items-baseline justify-between font-mono">
          <span className="text-2xl font-extrabold tabular-nums text-white">28.4</span>
          <span className="text-xl font-extrabold tabular-nums text-lime-400">42.8</span>
        </div>
        <div className="flex items-center justify-between text-[9px] font-mono text-slate-400 uppercase">
          <span>KM/H</span>
          <span>KM</span>
        </div>
      </div>
    );
  }

  if (id === 'oled_eco') {
    return (
      <div className="odo-oled-panel rounded-xl p-3 border text-white">
        <div className="flex items-center justify-between text-[9px] font-mono text-emerald-400/90 uppercase tracking-wider">
          <span>OLED 0% LUZ</span>
          <span>ECO BAT</span>
        </div>
        <div className="mt-1.5 flex items-baseline justify-between font-mono">
          <span className="text-2xl font-extrabold tabular-nums text-white">28.4</span>
          <span className="text-xl font-extrabold tabular-nums text-emerald-400">42.8</span>
        </div>
        <div className="flex items-center justify-between text-[9px] font-mono text-neutral-500 uppercase">
          <span>KM/H</span>
          <span>DIST KM</span>
        </div>
      </div>
    );
  }

  if (id === 'casio_amber') {
    return (
      <div className="odo-casio-amber-bezel rounded-xl p-2 border">
        <div className="odo-casio-amber-lcd-glow rounded-lg px-3 py-2.5 font-mono">
          <div className="flex items-center justify-between text-[9px] font-bold text-amber-400/80 uppercase tracking-wider">
            <span>G-SHOCK · GPS</span>
            <span>AMBER EL</span>
          </div>
          <div className="mt-1 flex items-baseline justify-between odo-casio-amber-digit">
            <span className="text-2xl font-extrabold tabular-nums">28.4</span>
            <span className="text-xl font-extrabold tabular-nums">42.8</span>
          </div>
          <div className="flex items-center justify-between text-[9px] font-bold text-amber-500/75 uppercase">
            <span>KM/H</span>
            <span>DIST KM</span>
          </div>
        </div>
      </div>
    );
  }

  if (id === 'night_red') {
    return (
      <div className="odo-night-red-panel rounded-xl p-3 border">
        <div className="flex items-center justify-between text-[9px] font-mono text-red-500/80 uppercase tracking-wider">
          <span>NOCTURNO</span>
          <span>OLED RED</span>
        </div>
        <div className="mt-1.5 flex items-baseline justify-between font-mono">
          <span className="text-2xl font-extrabold tabular-nums text-red-500">28.4</span>
          <span className="text-xl font-extrabold tabular-nums text-red-400/90">42.8</span>
        </div>
        <div className="flex items-center justify-between text-[9px] font-mono text-red-900 uppercase">
          <span>KM/H</span>
          <span>DIST KM</span>
        </div>
      </div>
    );
  }

  if (id === 'garmin_solar') {
    return (
      <div className="rounded-xl border-2 border-sky-600/50 bg-[#f4f8fc] dark:bg-[#0a1524] p-3">
        <div className="flex items-center justify-between text-[9px] font-mono font-bold text-blue-700 dark:text-sky-400 uppercase">
          <span>SOLAR GPS</span>
          <span>+310M</span>
        </div>
        <div className="mt-1.5 grid grid-cols-2 gap-2 border-t border-sky-200 dark:border-sky-900/70 pt-1.5 font-mono">
          <div>
            <span className="text-2xl font-black tabular-nums text-blue-700 dark:text-sky-300">28.4</span>
            <p className="text-[9px] font-bold text-slate-500 dark:text-slate-400">KM/H</p>
          </div>
          <div className="border-l border-sky-200 dark:border-sky-900/70 pl-2">
            <span className="text-2xl font-black tabular-nums text-orange-600 dark:text-orange-400">42.8</span>
            <p className="text-[9px] font-bold text-slate-500 dark:text-slate-400">DIST KM</p>
          </div>
        </div>
      </div>
    );
  }

  if (id === 'sunset_strava') {
    return (
      <div className="odo-sunset-panel rounded-xl p-3 border text-white">
        <div className="flex items-center justify-between text-[9px] font-mono text-orange-300/85 uppercase tracking-wider">
          <span>SUNSET PRO</span>
          <span className="text-amber-300">LIVE</span>
        </div>
        <div className="mt-1.5 flex items-baseline justify-between font-display">
          <span className="text-2xl font-extrabold tabular-nums text-orange-400">28.4</span>
          <span className="text-xl font-extrabold tabular-nums text-amber-300">42.8</span>
        </div>
        <div className="flex items-center justify-between text-[9px] font-mono text-orange-200/60 uppercase">
          <span>KM/H</span>
          <span>KM</span>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3">
      <div className="flex items-center justify-between text-[9px] font-mono text-slate-500 uppercase">
        <span>GPS ±4M</span>
        <span>LISTO</span>
      </div>
      <div className="mt-1.5 flex items-baseline justify-between">
        <span className="font-display text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white">28.4</span>
        <span className="font-display text-xl font-extrabold tabular-nums text-sky-600 dark:text-sky-400">42.8</span>
      </div>
      <div className="flex items-center justify-between text-[9px] text-slate-500">
        <span>km/h</span>
        <span>km</span>
      </div>
    </div>
  );
};

export const SettingsView: React.FC<SettingsViewProps> = ({
  odometerTheme,
  onChangeOdometerTheme,
  wallpaper = DEFAULT_WALLPAPER_CONFIG,
  onChangeWallpaper,
  odometerLayout,
  onChangeOdometerLayout,
  totalHistoryDistanceMeters,
  activeRideDistanceMeters,
  rides,
  riderPrefs,
  onChangeRiderPrefs,
  bikeGarage,
  onChangeBikeGarage,
  themePreference,
  isDark,
  solarWindow,
  onChangeThemePreference,
  autoPauseEnabled,
  onToggleAutoPause,
  wakeLockActive,
  onToggleWakeLock,
  batterySaverMode,
  onToggleBatterySaver,
  installedAppInfo = null,
  availableUpdate = null,
  checkingUpdate = false,
  onCheckForUpdates,
  onOpenUpdateModal,
  onBackToOdometer,
}) => {
  const [newMaintName, setNewMaintName] = useState('');
  const [newMaintInterval, setNewMaintInterval] = useState('500');
  const [voiceTestFeedback, setVoiceTestFeedback] = useState<string | null>(null);

  // Multi-bike garage creation state (#6)
  const [showAddBikeForm, setShowAddBikeForm] = useState(false);
  const [newBikeName, setNewBikeName] = useState('');
  const [newBikeType, setNewBikeType] = useState<BikeType>('mtb');
  const [newBikeWeight, setNewBikeWeight] = useState('12.5');
  const [newBikeBaseKm, setNewBikeBaseKm] = useState('0');

  // App wallpaper upload state
  const wallpaperInputRef = useRef<HTMLInputElement | null>(null);
  const [wallpaperBusy, setWallpaperBusy] = useState(false);
  const [wallpaperError, setWallpaperError] = useState<string | null>(null);

  const activeWallpaperUrl = resolveWallpaperImageUrl(wallpaper);

  const handleUploadWallpaperFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onChangeWallpaper) return;
    setWallpaperBusy(true);
    setWallpaperError(null);
    try {
      const dataUrl = await processCustomWallpaperFile(file);
      onChangeWallpaper(
        {
          ...wallpaper,
          source: 'custom',
          customDataUrl: dataUrl,
        },
        'Fondo de pantalla actualizado con tu foto.'
      );
    } catch {
      setWallpaperError('No se pudo cargar esa imagen. Probá con otra foto JPG o PNG.');
    } finally {
      setWallpaperBusy(false);
    }
  };

  const { heroMetrics, secondaryMetrics, baseTotalKm } = odometerLayout;
  const activeSet = new Set<OdometerMetricId>([...heroMetrics, ...secondaryMetrics]);
  const hiddenMetrics = ODOMETER_METRICS.filter((m) => !activeSet.has(m.id));

  const historyKm = totalHistoryDistanceMeters / 1000;
  const combinedTotalKm = (baseTotalKm || 0) + historyKm + activeRideDistanceMeters / 1000;

  const bikes = getNormalizedBikes(bikeGarage);
  const activeBike = getActiveBike(bikeGarage);
  const activeBikeTotalKm = computeBikeTotalKm(
    activeBike,
    rides,
    bikeGarage,
    activeRideDistanceMeters,
    baseTotalKm || 0
  );
  const maintenanceSummary = getMaintenanceSummaryForComponents(
    activeBike.components,
    activeBikeTotalKm
  );
  const speechAvailable = isSpeechSupported();

  const updateActiveBike = (updater: (bike: BikeProfile) => BikeProfile) => {
    const nextBikes = bikes.map((b) => (b.id === activeBike.id ? updater(b) : b));
    onChangeBikeGarage(syncGarageWithBikes(nextBikes, activeBike.id));
  };

  const handleSelectBike = (bikeId: string) => {
    onChangeBikeGarage(syncGarageWithBikes(bikes, bikeId));
  };

  const handleAddBike = (e: React.FormEvent) => {
    e.preventDefault();
    if (bikes.length >= 10) return;
    const cleanName = newBikeName.trim();
    if (!cleanName) return;
    const parsedWeight = Number.parseFloat(newBikeWeight.replace(',', '.'));
    const parsedBaseKm = Number.parseFloat(newBikeBaseKm.replace(',', '.'));
    const created = createDefaultBikeProfile(
      `bike_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      cleanName,
      newBikeType,
      Number.isFinite(parsedWeight) ? parsedWeight : 11,
      Number.isFinite(parsedBaseKm) ? parsedBaseKm : 0
    );
    onChangeBikeGarage(syncGarageWithBikes([...bikes, created], created.id));
    setNewBikeName('');
    setNewBikeWeight('12');
    setNewBikeBaseKm('0');
    setShowAddBikeForm(false);
  };

  const handleDeleteActiveBike = () => {
    if (bikes.length <= 1) return;
    const remaining = bikes.filter((b) => b.id !== activeBike.id);
    onChangeBikeGarage(syncGarageWithBikes(remaining, remaining[0].id));
  };

  const handleMarkServiceDone = (itemId: string) => {
    const roundedNowKm = Math.round(activeBikeTotalKm * 10) / 10;
    updateActiveBike((bike) => ({
      ...bike,
      components: bike.components.map((c) =>
        c.id === itemId ? { ...c, lastServiceKm: roundedNowKm, lastServiceAt: Date.now() } : c
      ),
    }));
  };

  const handleAddMaintenanceItem = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newMaintName.trim();
    const interval = Math.max(20, Math.min(50_000, Math.round(Number(newMaintInterval) || 500)));
    if (!cleanName) return;
    updateActiveBike((bike) => ({
      ...bike,
      components: [
        ...bike.components,
        {
          id: `maint_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: cleanName.slice(0, 70),
          intervalKm: interval,
          lastServiceKm: Math.round(activeBikeTotalKm * 10) / 10,
          lastServiceAt: Date.now(),
        },
      ],
    }));
    setNewMaintName('');
    setNewMaintInterval('500');
  };

  const handleDeleteMaintenanceItem = (itemId: string) => {
    updateActiveBike((bike) => ({
      ...bike,
      components: bike.components.filter((c) => c.id !== itemId),
    }));
  };

  const applyPreset = (presetId: (typeof ODOMETER_LAYOUT_PRESETS)[number]['id']) => {
    const preset = ODOMETER_LAYOUT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    onChangeOdometerLayout({
      ...odometerLayout,
      presetId: preset.id,
      heroMetrics: [...preset.heroMetrics],
      secondaryMetrics: [...preset.secondaryMetrics],
    });
  };

  const swapHeroMetrics = () => {
    if (heroMetrics.length !== 2) return;
    onChangeOdometerLayout({
      ...odometerLayout,
      presetId: 'custom',
      heroMetrics: [heroMetrics[1], heroMetrics[0]],
    });
  };

  const demoteHeroToSecondary = (id: OdometerMetricId) => {
    if (heroMetrics.length <= 1) return;
    onChangeOdometerLayout({
      ...odometerLayout,
      presetId: 'custom',
      heroMetrics: heroMetrics.filter((m) => m !== id),
      secondaryMetrics: [id, ...secondaryMetrics],
    });
  };

  const promoteSecondaryToHero = (id: OdometerMetricId) => {
    const nextSecondary = secondaryMetrics.filter((m) => m !== id);
    if (heroMetrics.length < 2) {
      onChangeOdometerLayout({
        ...odometerLayout,
        presetId: 'custom',
        heroMetrics: [...heroMetrics, id],
        secondaryMetrics: nextSecondary,
      });
    } else {
      const displaced = heroMetrics[1];
      onChangeOdometerLayout({
        ...odometerLayout,
        presetId: 'custom',
        heroMetrics: [heroMetrics[0], id],
        secondaryMetrics: [displaced, ...nextSecondary],
      });
    }
  };

  const moveSecondary = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= secondaryMetrics.length) return;
    const copy = [...secondaryMetrics];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    onChangeOdometerLayout({
      ...odometerLayout,
      presetId: 'custom',
      secondaryMetrics: copy,
    });
  };

  const hideSecondaryMetric = (id: OdometerMetricId) => {
    onChangeOdometerLayout({
      ...odometerLayout,
      presetId: 'custom',
      secondaryMetrics: secondaryMetrics.filter((m) => m !== id),
    });
  };

  const addHiddenMetric = (id: OdometerMetricId, toHero: boolean) => {
    if (toHero) {
      if (heroMetrics.length < 2) {
        onChangeOdometerLayout({
          ...odometerLayout,
          presetId: 'custom',
          heroMetrics: [...heroMetrics, id],
        });
      } else {
        const displaced = heroMetrics[1];
        onChangeOdometerLayout({
          ...odometerLayout,
          presetId: 'custom',
          heroMetrics: [heroMetrics[0], id],
          secondaryMetrics: [displaced, ...secondaryMetrics],
        });
      }
      return;
    }

    onChangeOdometerLayout({
      ...odometerLayout,
      presetId: 'custom',
      secondaryMetrics: [...secondaryMetrics, id],
    });
  };

  const handleBaseKmChange = (raw: string) => {
    const cleaned = raw.replace(',', '.');
    const parsed = cleaned === '' ? 0 : Number.parseFloat(cleaned);
    const safe = Number.isFinite(parsed) && parsed >= 0 ? Math.min(999_999, Math.round(parsed * 10) / 10) : 0;
    onChangeOdometerLayout({
      ...odometerLayout,
      baseTotalKm: safe,
    });
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Section 1: Odometer Visual Themes */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Palette className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              Aspecto y temas del Odómetro
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Elegí el estilo visual que más te guste para pedalear de día o de noche. Todos tus ajustes, Mi Bici y contacto SOS se guardan en tu dispositivo y se sincronizan con tu cuenta de Google.
            </p>
          </div>
          <button
            type="button"
            onClick={onBackToOdometer}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold whitespace-nowrap"
          >
            Ver en el Odómetro
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {ODOMETER_THEMES.map((theme) => {
            const active = odometerTheme === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => onChangeOdometerTheme(theme.id)}
                className={`text-left rounded-2xl border p-3.5 transition-all space-y-3 ${
                  active
                    ? 'border-sky-500 ring-2 ring-sky-500/25 bg-sky-50/40 dark:bg-sky-950/25'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-slate-50/50 dark:bg-slate-900/60'
                }`}
              >
                <ThemeMiniPreview id={theme.id} />

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-white">{theme.name}</span>
                    {active ? (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-sky-600 text-white px-2 py-0.5 text-[10px] font-bold">
                        <Check className="w-3 h-3" />
                        Activo
                      </span>
                    ) : (
                      <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        {theme.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{theme.tagline}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 1B: App & Odometer Wallpaper */}
      {onChangeWallpaper && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ImageIcon className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                Fondo de pantalla de la app
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Personalizá el fondo de MaxBike y del odómetro con una foto de tu galería o uno de los paisajes incluidos. Se guarda offline en tu teléfono.
              </p>
            </div>
            {wallpaper.source !== 'none' && (
              <button
                type="button"
                onClick={() =>
                  onChangeWallpaper(
                    { ...wallpaper, source: 'none' },
                    'Fondo de pantalla quitado.'
                  )
                }
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/50 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Quitar fondo
              </button>
            )}
          </div>

          {/* Live preview & gallery picker */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
            <div
              className="md:col-span-6 relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 min-h-[144px] flex flex-col justify-between p-4"
              style={{
                background:
                  'linear-gradient(150deg, #0f172a 0%, #1e293b 55%, #020617 100%)',
              }}
            >
              {activeWallpaperUrl && (
                <img
                  src={activeWallpaperUrl}
                  alt="Vista previa del fondo de pantalla"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover"
                  style={{
                    filter: wallpaper.blurPx > 0 ? `blur(${wallpaper.blurPx}px)` : undefined,
                    transform: wallpaper.blurPx > 0 ? 'scale(1.06)' : undefined,
                  }}
                />
              )}
              <div
                className="absolute inset-0"
                style={{
                  backgroundColor: activeWallpaperUrl
                    ? `rgba(9, 14, 23, ${wallpaper.dimPct / 100})`
                    : 'rgba(15, 23, 42, 0.35)',
                }}
              />
              <div className="relative z-10 flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-200/90">
                <span>
                  {wallpaper.source === 'none'
                    ? 'Sin fondo activo'
                    : wallpaper.source === 'custom'
                    ? 'Foto de tu galería'
                    : WALLPAPER_PRESETS.find((p) => p.id === wallpaper.presetId)?.name ?? 'Fondo activo'}
                </span>
                <span>{wallpaper.scope === 'all' ? 'Toda la app' : 'Solo odómetro'}</span>
              </div>
              <div className="relative z-10 mt-3 flex items-baseline justify-between font-mono text-white">
                <div>
                  <span className="text-3xl font-extrabold tabular-nums">28.4</span>
                  <span className="ml-1 text-[11px] font-semibold text-slate-200">km/h</span>
                </div>
                <div className="text-right">
                  <span className="text-xl font-extrabold tabular-nums text-sky-300">42.8</span>
                  <span className="ml-1 text-[11px] font-semibold text-slate-200">km</span>
                </div>
              </div>
            </div>

            <div className="md:col-span-6 flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <input
                  ref={wallpaperInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleUploadWallpaperFile(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={wallpaperBusy}
                  onClick={() => wallpaperInputRef.current?.click()}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <Upload className="w-4 h-4" />
                  {wallpaperBusy
                    ? 'Procesando imagen...'
                    : wallpaper.customDataUrl
                    ? 'Cambiar foto de tu galería'
                    : 'Elegir foto de tu galería'}
                </button>
                {wallpaper.customDataUrl && wallpaper.source !== 'custom' && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeWallpaper(
                        { ...wallpaper, source: 'custom' },
                        'Volviste a tu foto personalizada.'
                      )
                    }
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Volver a usar mi foto guardada
                  </button>
                )}
                {wallpaperError && (
                  <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                    {wallpaperError}
                  </p>
                )}
              </div>

              {/* Scope selector */}
              <div className="space-y-1.5">
                <span className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                  Dónde mostrar el fondo
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'all' as const, label: 'Toda la app' },
                    { id: 'odometer' as const, label: 'Solo en el odómetro' },
                  ].map((opt) => {
                    const selected = wallpaper.scope === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onChangeWallpaper({ ...wallpaper, scope: opt.id })
                        }
                        className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                          selected
                            ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Built-in cycling wallpapers */}
          <div className="space-y-2">
            <span className="block text-xs font-bold text-slate-700 dark:text-slate-200">
              Fondos incluidos (funcionan sin internet)
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {WALLPAPER_PRESETS.map((preset) => {
                const selected =
                  wallpaper.source === 'preset' && wallpaper.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      onChangeWallpaper(
                        { ...wallpaper, source: 'preset', presetId: preset.id },
                        `Fondo "${preset.name}" activado.`
                      )
                    }
                    className={`group text-left rounded-2xl overflow-hidden border transition-all ${
                      selected
                        ? 'border-sky-500 ring-2 ring-sky-500/25'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div
                      className="relative h-28 w-full overflow-hidden"
                      style={{ background: preset.fallbackGradient }}
                    >
                      <img
                        src={preset.imageUrl}
                        alt={preset.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/15 to-transparent" />
                      {selected && (
                        <span className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-lg bg-sky-600 text-white px-2 py-0.5 text-[10px] font-bold">
                          <Check className="w-3 h-3" />
                          Activo
                        </span>
                      )}
                      <div className="absolute bottom-2 left-2.5 right-2.5 text-white">
                        <p className="text-xs font-bold leading-tight">{preset.name}</p>
                        <p className="text-[10px] text-slate-200/90 leading-snug truncate">
                          {preset.subtitle}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Contrast & Blur Sliders */}
          {wallpaper.source !== 'none' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
              <label className="block space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-700 dark:text-slate-200">
                    Oscurecimiento para leer mejor
                  </span>
                  <span className="font-mono tabular-nums font-bold text-sky-600 dark:text-sky-400">
                    {wallpaper.dimPct}%
                  </span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={85}
                  step={5}
                  value={wallpaper.dimPct}
                  onChange={(e) =>
                    onChangeWallpaper({
                      ...wallpaper,
                      dimPct: Number(e.target.value),
                    })
                  }
                  className="w-full accent-sky-600 h-2 cursor-pointer"
                />
              </label>

              <label className="block space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-700 dark:text-slate-200">
                    Desenfoque suave
                  </span>
                  <span className="font-mono tabular-nums font-bold text-sky-600 dark:text-sky-400">
                    {wallpaper.blurPx === 0 ? 'Sin blur' : `${wallpaper.blurPx} px`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={10}
                  step={1}
                  value={wallpaper.blurPx}
                  onChange={(e) =>
                    onChangeWallpaper({
                      ...wallpaper,
                      blurPx: Number(e.target.value),
                    })
                  }
                  className="w-full accent-sky-600 h-2 cursor-pointer"
                />
              </label>
            </div>
          )}
        </section>
      )}

      {/* Section 2: Customizable Odometer Layout, Positions & Metrics */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <LayoutGrid className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              Disposición y datos en pantalla
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Elegí un diseño predeterminado o armalo a tu gusto: qué datos van grandes arriba, el orden en la grilla y cuáles ocultar.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onChangeOdometerLayout({
                ...DEFAULT_ODOMETER_LAYOUT,
                baseTotalKm: odometerLayout.baseTotalKm,
              })
            }
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restaurar estándar
          </button>
        </div>

        {/* Presets */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-slate-700 dark:text-slate-200">Diseños predeterminados</span>
            {odometerLayout.presetId === 'custom' && (
              <span className="font-semibold text-sky-600 dark:text-sky-400">Personalizado</span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {ODOMETER_LAYOUT_PRESETS.map((preset) => {
              const selected = odometerLayout.presetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                  className={`text-left rounded-xl border p-3 transition-colors space-y-1 ${
                    selected
                      ? 'border-sky-500 bg-sky-50/60 dark:bg-sky-950/30'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">{preset.name}</span>
                    {selected && <Check className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    {preset.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Layout Schematic + Customizer */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-2 border-t border-slate-100 dark:border-slate-800">
          {/* Left: Hero slots + Secondary ordered list */}
          <div className="lg:col-span-7 space-y-4">
            {/* Hero slots (1 or 2) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  1. Números grandes arriba ({heroMetrics.length}/2)
                </span>
                {heroMetrics.length === 2 && (
                  <button
                    type="button"
                    onClick={swapHeroMetrics}
                    className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    Intercambiar lugar
                  </button>
                )}
              </div>

              <div className="space-y-2">
                {heroMetrics.map((id, idx) => {
                  const meta = ODOMETER_METRICS_MAP[id];
                  return (
                    <div
                      key={id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-sky-500/35 bg-sky-50/40 dark:bg-sky-950/20 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {idx === 0 ? 'Principal izquierdo' : 'Principal derecho'} · {meta.label}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          Ej: {meta.sampleValue} {meta.unit}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={heroMetrics.length <= 1}
                        onClick={() => demoteHeroToSecondary(id)}
                        title={
                          heroMetrics.length <= 1
                            ? 'Debe quedar al menos 1 dato principal arriba'
                            : 'Mover a la grilla inferior'
                        }
                        className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 inline-flex items-center gap-1 shrink-0"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                        Bajar
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Secondary Grid Metrics */}
            <div className="space-y-2">
              <span className="block text-xs font-bold text-slate-800 dark:text-slate-100">
                2. Grilla inferior ({secondaryMetrics.length} activos)
              </span>

              {secondaryMetrics.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-3">
                  No hay datos en la grilla inferior. Agregá alguno desde la lista de datos disponibles.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {secondaryMetrics.map((id, idx) => {
                    const meta = ODOMETER_METRICS_MAP[id];
                    return (
                      <div
                        key={id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {idx + 1}. {meta.label}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveSecondary(idx, -1)}
                            aria-label={`Subir orden de ${meta.label}`}
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-30 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === secondaryMetrics.length - 1}
                            onClick={() => moveSecondary(idx, 1)}
                            aria-label={`Bajar orden de ${meta.label}`}
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-30 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => promoteSecondaryToHero(id)}
                            title="Poner grande arriba"
                            className="min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/40 inline-flex items-center gap-1"
                          >
                            <ArrowUpToLine className="w-3.5 h-3.5" />
                            Arriba
                          </button>
                          <button
                            type="button"
                            onClick={() => hideSecondaryMetric(id)}
                            title="Sacar del odómetro"
                            aria-label={`Ocultar ${meta.label}`}
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          >
                            <EyeOff className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right: Hidden Metrics + Cumulative Odometer Base km */}
          <div className="lg:col-span-5 space-y-4">
            <div className="space-y-2">
              <span className="block text-xs font-bold text-slate-800 dark:text-slate-100">
                3. Datos disponibles para agregar ({hiddenMetrics.length})
              </span>
              {hiddenMetrics.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                  Tenés todos los datos visibles en el odómetro.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {hiddenMetrics.map((meta) => (
                    <div
                      key={meta.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-3 py-2"
                    >
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
                        {meta.label}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => addHiddenMetric(meta.id, true)}
                          className="min-h-[32px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-sky-700 dark:text-sky-300"
                        >
                          Arriba
                        </button>
                        <button
                          type="button"
                          onClick={() => addHiddenMetric(meta.id, false)}
                          className="min-h-[32px] px-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <Plus className="w-3 h-3" />
                          Agregar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Prior Odometer Mileage */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
              <div>
                <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                  Kilómetros acumulados previos
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Si ya venías usando otro velocímetro, cargá tus km anteriores para sumarlos a tu historial en <strong>Km totales acumulados</strong>.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={999999}
                  step="0.1"
                  value={baseTotalKm || ''}
                  onChange={(e) => handleBaseKmChange(e.target.value)}
                  placeholder="0"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
                />
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 shrink-0">km</span>
              </div>
              <p className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                Historial GPS: {historyKm.toFixed(1)} km · Total acumulado: {combinedTotalKm.toFixed(1)} km
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: General App Appearance & Odometer Behavior */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Modo Día / Noche de la aplicación</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {solarWindow
              ? `En modo Automático cambia a oscuro al atardecer según tu GPS (hoy: atardecer ${solarWindow.sunsetLabel} · amanecer ${solarWindow.sunriseLabel}).`
              : 'En modo Automático cambia a oscuro automáticamente al atardecer según tu ubicación GPS.'}
          </p>
          <div className="grid grid-cols-3 gap-2 pt-1">
            {[
              { id: 'auto' as const, label: `Auto (${isDark ? 'Noche' : 'Día'})`, icon: <Sunrise className="w-4 h-4" /> },
              { id: 'light' as const, label: 'Día', icon: <Sun className="w-4 h-4" /> },
              { id: 'dark' as const, label: 'Noche', icon: <Moon className="w-4 h-4" /> },
            ].map((opt) => {
              const selected = themePreference === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeThemePreference(opt.id)}
                  className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-xs font-semibold flex flex-col items-center justify-center gap-1 transition-colors ${
                    selected
                      ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {opt.icon}
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Preferencias del Odómetro GPS</h3>
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => onToggleAutoPause(!autoPauseEnabled)}
              className="w-full flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60"
            >
              <div className="flex items-center gap-2.5">
                <PauseCircle className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">Auto-Pausa al detenerse</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Pausa el tiempo en movimiento si bajás de 1.5 km/h.
                  </p>
                </div>
              </div>
              <span
                className={`text-xs font-bold px-2.5 py-1 rounded-lg ${
                  autoPauseEnabled
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {autoPauseEnabled ? 'Activo' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleWakeLock(!wakeLockActive)}
              className="w-full flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60"
            >
              <div className="flex items-center gap-2.5">
                <Lock className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">Mantener pantalla encendida</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Evita que el celular apague la pantalla mientras mirás el odómetro.
                  </p>
                </div>
              </div>
              <span
                className={`text-xs font-bold px-2.5 py-1 rounded-lg ${
                  wakeLockActive
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {wakeLockActive ? 'Activo' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onToggleBatterySaver(!batterySaverMode)}
              className="w-full flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60"
            >
              <div className="flex items-center gap-2.5">
                <BatteryCharging className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">Ahorro extremo de batería</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Muestreo GPS cada 10–12 m, sin consultas de red y sin forzar pantalla encendida. Ideal para salidas largas en el bolsillo.
                  </p>
                </div>
              </div>
              <span
                className={`text-xs font-bold px-2.5 py-1 rounded-lg shrink-0 ${
                  batterySaverMode
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {batterySaverMode ? 'Activo' : 'Off'}
              </span>
            </button>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed pt-1">
            Además, MaxBike pausa automáticamente el mapa, los gráficos y el GPS en espera cuando bloqueás la pantalla.
          </p>
        </section>
      </div>

      {/* Section 4: Multi-Bike Garage & Component Maintenance (#6) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Wrench className="w-5 h-5 text-amber-500" />
              Mi Garaje y Mantenimiento ({bikes.length})
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Llevá el desgaste separado por cada bicicleta. La bici activa se usa en el odómetro y al guardar cada salida.
            </p>
          </div>
          {bikes.length < 10 && (
            <button
              type="button"
              onClick={() => setShowAddBikeForm((v) => !v)}
              className="min-h-[38px] px-3.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              {showAddBikeForm ? 'Cancelar' : 'Agregar bici'}
            </button>
          )}
        </div>

        {/* Add Bike Inline Form */}
        {showAddBikeForm && (
          <form
            onSubmit={handleAddBike}
            className="rounded-xl border border-sky-500/40 bg-sky-50/50 dark:bg-sky-950/20 p-4 space-y-3"
          >
            <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Bike className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              Nueva bicicleta en tu garaje
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <input
                type="text"
                maxLength={50}
                value={newBikeName}
                onChange={(e) => setNewBikeName(e.target.value)}
                placeholder="Ej. Venzo Raptor R29"
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
              />
              <select
                value={newBikeType}
                onChange={(e) => setNewBikeType(e.target.value as BikeType)}
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
              >
                {(Object.keys(BIKE_TYPE_LABELS) as BikeType[]).map((t) => (
                  <option key={t} value={t}>
                    {BIKE_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={5}
                  max={40}
                  step="0.5"
                  value={newBikeWeight}
                  onChange={(e) => setNewBikeWeight(e.target.value)}
                  aria-label="Peso de la bicicleta en kilos"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-white"
                />
                <span className="text-xs text-slate-500 shrink-0">kg</span>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  max={999999}
                  step="1"
                  value={newBikeBaseKm}
                  onChange={(e) => setNewBikeBaseKm(e.target.value)}
                  aria-label="Kilómetros previos de la bici"
                  placeholder="0"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-white"
                />
                <span className="text-xs text-slate-500 shrink-0">km prev.</span>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={!newBikeName.trim()}
                className="min-h-[38px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-40"
              >
                Guardar bicicleta
              </button>
            </div>
          </form>
        )}

        {/* Bike Switcher Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {bikes.map((bike) => {
            const isSelected = bike.id === activeBike.id;
            const bikeKm = computeBikeTotalKm(
              bike,
              rides,
              bikeGarage,
              activeRideDistanceMeters,
              baseTotalKm || 0
            );
            const bikeOverdue = getMaintenanceSummaryForComponents(bike.components, bikeKm).overdueCount;
            return (
              <button
                key={bike.id}
                type="button"
                onClick={() => handleSelectBike(bike.id)}
                className={`text-left rounded-xl border p-3 transition-colors space-y-1 ${
                  isSelected
                    ? 'border-sky-500 ring-2 ring-sky-500/20 bg-sky-50/60 dark:bg-sky-950/30'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                    <Bike className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                    {bike.name}
                  </span>
                  {bikeOverdue > 0 ? (
                    <span className="px-1.5 py-0.5 rounded-md bg-rose-500/15 text-rose-600 dark:text-rose-400 text-[10px] font-bold shrink-0">
                      {bikeOverdue} venc.
                    </span>
                  ) : isSelected ? (
                    <span className="px-1.5 py-0.5 rounded-md bg-sky-600 text-white text-[10px] font-bold shrink-0">
                      Activa
                    </span>
                  ) : null}
                </div>
                <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {BIKE_TYPE_LABELS[bike.type]} · {bike.weightKg} kg · {bikeKm.toFixed(1)} km
                </p>
              </button>
            );
          })}
        </div>

        {/* Active Bike Profile Editor */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
              Editando: {activeBike.name} ·{' '}
              <span className="font-mono text-sky-700 dark:text-sky-300">
                {activeBikeTotalKm.toFixed(1)} km acumulados
              </span>
            </span>
            {bikes.length > 1 && (
              <button
                type="button"
                onClick={handleDeleteActiveBike}
                className="min-h-[32px] px-2.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-rose-50 dark:hover:bg-rose-950/30"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Quitar bici
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            <div>
              <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Nombre</label>
              <input
                type="text"
                maxLength={50}
                value={activeBike.name}
                onChange={(e) => updateActiveBike((b) => ({ ...b, name: e.target.value }))}
                aria-label="Nombre de la bicicleta activa"
                className="w-full min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Tipo</label>
              <select
                value={activeBike.type}
                onChange={(e) => updateActiveBike((b) => ({ ...b, type: e.target.value as BikeType }))}
                className="w-full min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
              >
                {(Object.keys(BIKE_TYPE_LABELS) as BikeType[]).map((t) => (
                  <option key={t} value={t}>
                    {BIKE_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Peso (kg)</label>
              <input
                type="number"
                min={5}
                max={40}
                step="0.5"
                value={activeBike.weightKg}
                onChange={(e) => {
                  const val = Number.parseFloat(e.target.value);
                  if (Number.isFinite(val)) {
                    updateActiveBike((b) => ({
                      ...b,
                      weightKg: Math.max(5, Math.min(40, Math.round(val * 10) / 10)),
                    }));
                  }
                }}
                className="w-full min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Km previos de esta bici</label>
              <input
                type="number"
                min={0}
                max={999999}
                step="1"
                value={activeBike.baseKm || ''}
                placeholder="0"
                onChange={(e) => {
                  const raw = e.target.value;
                  const val = raw === '' ? 0 : Number.parseFloat(raw);
                  if (Number.isFinite(val) && val >= 0) {
                    updateActiveBike((b) => ({
                      ...b,
                      baseKm: Math.min(999_999, Math.round(val * 10) / 10),
                    }));
                  }
                }}
                className="w-full min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-white"
              />
            </div>
          </div>
        </div>

        <div className="space-y-2.5">
          {maintenanceSummary.items.map((item) => (
            <div
              key={item.id}
              className={`rounded-xl border p-3.5 space-y-2 ${
                item.status === 'overdue'
                  ? 'border-rose-400/60 bg-rose-50/50 dark:bg-rose-950/25'
                  : item.status === 'soon'
                    ? 'border-amber-400/60 bg-amber-50/50 dark:bg-amber-950/20'
                    : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{item.name}</p>
                  <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    Uso: {item.kmSinceService} / {item.intervalKm} km ·{' '}
                    {item.status === 'overdue' ? (
                      <span className="font-bold text-rose-600 dark:text-rose-400">
                        Vencido hace {Math.abs(item.remainingKm)} km
                      </span>
                    ) : (
                      <span>Faltan {item.remainingKm} km</span>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleMarkServiceDone(item.id)}
                    className="min-h-[36px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Service hecho
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteMaintenanceItem(item.id)}
                    aria-label={`Eliminar ${item.name}`}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:border-rose-300"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <progress
                value={item.wearPct}
                max={100}
                className={`w-full h-2 rounded-full overflow-hidden [&::-webkit-progress-bar]:bg-slate-200 dark:[&::-webkit-progress-bar]:bg-slate-800 ${
                  item.status === 'overdue'
                    ? '[&::-webkit-progress-value]:bg-rose-500 [&::-moz-progress-bar]:bg-rose-500'
                    : item.status === 'soon'
                      ? '[&::-webkit-progress-value]:bg-amber-500 [&::-moz-progress-bar]:bg-amber-500'
                      : '[&::-webkit-progress-value]:bg-emerald-500 [&::-moz-progress-bar]:bg-emerald-500'
                }`}
              />
            </div>
          ))}
        </div>

        {/* Add Custom Maintenance Item */}
        <form onSubmit={handleAddMaintenanceItem} className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
          <input
            type="text"
            maxLength={70}
            value={newMaintName}
            onChange={(e) => setNewMaintName(e.target.value)}
            placeholder="Nuevo control (ej. Rotar cubiertas, líquido tubeless...)"
            className="flex-1 min-w-[200px] min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
          />
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-500">Cada</span>
            <input
              type="number"
              min={20}
              max={50000}
              value={newMaintInterval}
              onChange={(e) => setNewMaintInterval(e.target.value)}
              aria-label="Intervalo en kilómetros"
              className="w-24 min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono tabular-nums text-slate-900 dark:text-white"
            />
            <span className="text-xs text-slate-500">km</span>
          </div>
          <button
            type="submit"
            disabled={!newMaintName.trim()}
            className="min-h-[42px] px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Agregar
          </button>
        </form>
      </section>

      {/* Section 5: Voice Coach + Calories Profile + Emergency SOS Contact */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Voice Coach */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-sky-500" />
                Avisos por voz en ruta
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Te anuncia por parlante o auriculares cada cuántos kilómetros llevás, velocidad promedio, tiempo y desvíos de ruta GPX.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onChangeRiderPrefs({ ...riderPrefs, voiceEnabled: !riderPrefs.voiceEnabled })
              }
              className={`min-h-[34px] px-3 rounded-lg text-xs font-bold shrink-0 ${
                riderPrefs.voiceEnabled
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {riderPrefs.voiceEnabled ? 'Activo' : 'Off'}
            </button>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Avisar cada:</p>
            <div className="grid grid-cols-4 gap-2">
              {([1, 2, 5, 10] as const).map((km) => (
                <button
                  key={km}
                  type="button"
                  onClick={() => onChangeRiderPrefs({ ...riderPrefs, voiceIntervalKm: km })}
                  className={`min-h-[40px] rounded-xl border text-xs font-mono font-bold transition-colors ${
                    riderPrefs.voiceIntervalKm === km
                      ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {km} km
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              disabled={!speechAvailable}
              onClick={() => {
                const ok = speakTestSample();
                setVoiceTestFeedback(
                  ok ? 'Reproduciendo ejemplo en español...' : 'Tu dispositivo no habilitó síntesis de voz.'
                );
                setTimeout(() => setVoiceTestFeedback(null), 3500);
              }}
              className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              <Volume2 className="w-3.5 h-3.5 text-sky-500" />
              Probar voz
            </button>
            {voiceTestFeedback && (
              <span className="text-[11px] text-sky-600 dark:text-sky-400">{voiceTestFeedback}</span>
            )}
          </div>
        </section>

        {/* Physical Profile (Calories) */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Flame className="w-4 h-4 text-amber-500" />
              Perfil físico y Calorías
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Se usa para estimar las calorías quemadas según velocidad, tiempo en movimiento y desnivel subido.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Tu peso (kg)
              </label>
              <input
                type="number"
                min={30}
                max={200}
                value={riderPrefs.riderWeightKg}
                onChange={(e) => {
                  const val = Math.max(30, Math.min(200, Math.round(Number(e.target.value) || 75)));
                  onChangeRiderPrefs({ ...riderPrefs, riderWeightKg: val });
                }}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Peso bici + carga (kg)
              </label>
              <input
                type="number"
                min={5}
                max={40}
                step="0.5"
                value={riderPrefs.bikeWeightKg}
                onChange={(e) => {
                  const val = Math.max(5, Math.min(40, Number(e.target.value) || 11));
                  onChangeRiderPrefs({ ...riderPrefs, bikeWeightKg: val });
                }}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Podés sumar la métrica <strong>Calorías</strong> al tablero principal desde la sección <em>Disposición y datos en pantalla</em> de arriba.
          </p>
        </section>

        {/* Hydration & Nutrition Reminders */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Droplets className="w-4 h-4 text-sky-500" />
                Alertas de hidratación y comida
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Te avisa en pantalla (y por voz si tenés el entrenador activado) según tu tiempo real pedaleando.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onChangeRiderPrefs({ ...riderPrefs, hydrationEnabled: !riderPrefs.hydrationEnabled })
              }
              className={`min-h-[34px] px-3 rounded-lg text-xs font-bold shrink-0 ${
                riderPrefs.hydrationEnabled
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {riderPrefs.hydrationEnabled ? 'Activo' : 'Off'}
            </button>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Tomar agua cada:</p>
            <div className="grid grid-cols-4 gap-2">
              {([15, 20, 30, 45] as const).map((min) => (
                <button
                  key={min}
                  type="button"
                  onClick={() => onChangeRiderPrefs({ ...riderPrefs, hydrationIntervalMin: min })}
                  className={`min-h-[38px] rounded-xl border text-xs font-mono font-bold transition-colors ${
                    riderPrefs.hydrationIntervalMin === min
                      ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {min} min
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Comer algo / energía cada:</p>
            <div className="grid grid-cols-4 gap-2">
              {(
                [
                  { v: 0, label: 'Off' },
                  { v: 30, label: '30 min' },
                  { v: 45, label: '45 min' },
                  { v: 60, label: '60 min' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.v}
                  type="button"
                  onClick={() => onChangeRiderPrefs({ ...riderPrefs, nutritionIntervalMin: opt.v })}
                  className={`min-h-[38px] rounded-xl border text-xs font-mono font-bold transition-colors ${
                    riderPrefs.nutritionIntervalMin === opt.v
                      ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Weekly & Monthly KM Goals */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Target className="w-4 h-4 text-emerald-500" />
              Metas de kilómetros
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Definí tus objetivos semanal y mensual para seguir el progreso y tu racha en la pestaña Historial → Estadísticas.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Meta semanal (km)
              </label>
              <input
                type="number"
                min={0}
                max={2000}
                value={riderPrefs.weeklyGoalKm}
                onChange={(e) => {
                  const val = Math.max(0, Math.min(2000, Math.round(Number(e.target.value) || 0)));
                  onChangeRiderPrefs({ ...riderPrefs, weeklyGoalKm: val });
                }}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Meta mensual (km)
              </label>
              <input
                type="number"
                min={0}
                max={10000}
                value={riderPrefs.monthlyGoalKm}
                onChange={(e) => {
                  const val = Math.max(0, Math.min(10000, Math.round(Number(e.target.value) || 0)));
                  onChangeRiderPrefs({ ...riderPrefs, monthlyGoalKm: val });
                }}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
              />
            </div>
          </div>
        </section>
      </div>

      {/* Section 6: Emergency SOS Contact */}
      <section className="rounded-2xl border border-rose-500/30 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-500" />
            Contacto de emergencia (Botón SOS)
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Configurá un número de WhatsApp (con código de país, ej. 54911...) para enviarle tu ubicación exacta en 2 toques desde el botón SOS del Odómetro.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Nombre del contacto
            </label>
            <input
              type="text"
              maxLength={60}
              value={riderPrefs.sosContactName}
              onChange={(e) =>
                onChangeRiderPrefs({ ...riderPrefs, sosContactName: e.target.value })
              }
              placeholder="Ej. Familia / Compañero de ruta"
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Teléfono WhatsApp (con código de país)
            </label>
            <input
              type="tel"
              maxLength={32}
              value={riderPrefs.sosPhone}
              onChange={(e) =>
                onChangeRiderPrefs({ ...riderPrefs, sosPhone: e.target.value })
              }
              placeholder="Ej. +54 9 11 1234-5678"
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Mensaje de auxilio predeterminado
          </label>
          <input
            type="text"
            maxLength={240}
            value={riderPrefs.sosMessage}
            onChange={(e) =>
              onChangeRiderPrefs({ ...riderPrefs, sosMessage: e.target.value })
            }
            className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
          />
        </div>
      </section>

      {/* Section 7: Cloud & Storage (Firebase vs Google Drive) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-3">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Cloud className="w-4 h-4 text-sky-500" />
              Nube y ahorro de espacio en Firebase
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {riderPrefs.syncPhotosToFirebase
                ? 'Las fotos comprimidas también se suben a Firebase (dentro del tope gratuito de 1 GB).'
                : 'Recomendado: a Firebase solo se suben tus recorridos, rutas, bicis y ajustes (casi sin ocupar espacio). Las fotos y videos se guardan en tu teléfono y se respaldan en Google Drive (15 GB).'}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(riderPrefs.syncPhotosToFirebase)}
            onClick={() =>
              onChangeRiderPrefs({
                ...riderPrefs,
                syncPhotosToFirebase: !riderPrefs.syncPhotosToFirebase,
              })
            }
            className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
              riderPrefs.syncPhotosToFirebase
                ? 'bg-sky-600 text-white'
                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
            }`}
          >
            {riderPrefs.syncPhotosToFirebase ? 'Subir fotos: Sí' : 'Solo recorridos'}
          </button>
        </div>
      </section>

      {/* Section 8: In-App Android APK Auto-Updates */}
      <section className="rounded-2xl border border-sky-500/35 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Download className="w-4 h-4 text-sky-500" />
              Actualizaciones automáticas de MaxBike
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {isNativeAppUpdaterSupported()
                ? `Versión instalada: v${installedAppInfo?.versionName || '1.0'} (build ${installedAppInfo?.versionCode ?? 1}). Cada vez que subas una mejora a GitHub, MaxBike te avisa acá mismo para actualizar en 1 toque sin perder tus datos ni el mapa.`
                : 'Cuando usás el APK en tu celular Android, MaxBike comprueba automáticamente nuevas versiones en GitHub y te deja actualizar desde adentro de la app.'}
            </p>
            {availableUpdate?.updateAvailable && (
              <p className="mt-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                ¡Disponible v{availableUpdate.latestVersionName}!{availableUpdate.notes ? ` · ${availableUpdate.notes}` : ''}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {availableUpdate?.updateAvailable && onOpenUpdateModal && (
              <button
                type="button"
                onClick={onOpenUpdateModal}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
              >
                <Download className="w-4 h-4 shrink-0" />
                Actualizar a v{availableUpdate.latestVersionName}
              </button>
            )}
            {onCheckForUpdates && (
              <button
                type="button"
                disabled={checkingUpdate}
                onClick={onCheckForUpdates}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 text-sky-500 shrink-0 ${checkingUpdate ? 'animate-spin' : ''}`} />
                {checkingUpdate ? 'Buscando...' : 'Buscar actualizaciones'}
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
