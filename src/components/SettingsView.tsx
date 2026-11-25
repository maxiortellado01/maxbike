import React from 'react';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  ArrowUpToLine,
  BatteryCharging,
  Check,
  EyeOff,
  LayoutGrid,
  Lock,
  Moon,
  Palette,
  PauseCircle,
  Plus,
  RotateCcw,
  Sun,
  Sunrise,
} from 'lucide-react';
import {
  DEFAULT_ODOMETER_LAYOUT,
  ODOMETER_LAYOUT_PRESETS,
  ODOMETER_METRICS,
  ODOMETER_METRICS_MAP,
} from '../data/odometerLayouts';
import { ODOMETER_THEMES } from '../data/odometerThemes';
import type {
  OdometerLayoutConfig,
  OdometerMetricId,
  OdometerThemeId,
  ThemePreference,
} from '../types/ride';

interface SettingsViewProps {
  odometerTheme: OdometerThemeId;
  onChangeOdometerTheme: (theme: OdometerThemeId) => void;
  odometerLayout: OdometerLayoutConfig;
  onChangeOdometerLayout: (layout: OdometerLayoutConfig) => void;
  totalHistoryDistanceMeters: number;
  themePreference: ThemePreference;
  isDark: boolean;
  onChangeThemePreference: (next: ThemePreference) => void;
  autoPauseEnabled: boolean;
  onToggleAutoPause: (enabled: boolean) => void;
  wakeLockActive: boolean;
  onToggleWakeLock: (enabled: boolean) => void;
  batterySaverMode: boolean;
  onToggleBatterySaver: (enabled: boolean) => void;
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
  odometerLayout,
  onChangeOdometerLayout,
  totalHistoryDistanceMeters,
  themePreference,
  isDark,
  onChangeThemePreference,
  autoPauseEnabled,
  onToggleAutoPause,
  wakeLockActive,
  onToggleWakeLock,
  batterySaverMode,
  onToggleBatterySaver,
  onBackToOdometer,
}) => {
  const { heroMetrics, secondaryMetrics, baseTotalKm } = odometerLayout;
  const activeSet = new Set<OdometerMetricId>([...heroMetrics, ...secondaryMetrics]);
  const hiddenMetrics = ODOMETER_METRICS.filter((m) => !activeSet.has(m.id));

  const historyKm = totalHistoryDistanceMeters / 1000;
  const combinedTotalKm = (baseTotalKm || 0) + historyKm;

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
              Elegí el estilo visual que más te guste para pedalear de día o de noche. Se guarda automáticamente en tu dispositivo.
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
            En modo Automático cambia a oscuro al anochecer (19:30 a 06:30).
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
    </div>
  );
};
