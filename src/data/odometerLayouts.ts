import type {
  OdometerLayoutConfig,
  OdometerLayoutPresetId,
  OdometerMetricId,
} from '../types/ride';

export interface OdometerMetricMeta {
  id: OdometerMetricId;
  label: string;
  casioLabel: string;
  unit: string;
  sampleValue: string;
}

export const ODOMETER_METRICS: OdometerMetricMeta[] = [
  {
    id: 'speed',
    label: 'Velocidad actual',
    casioLabel: 'VEL ACTUAL',
    unit: 'km/h',
    sampleValue: '28.4',
  },
  {
    id: 'distance',
    label: 'Distancia del viaje',
    casioLabel: 'DIST VIAJE',
    unit: 'km',
    sampleValue: '24.60',
  },
  {
    id: 'total_km',
    label: 'Km totales acumulados',
    casioLabel: 'ODO TOTAL',
    unit: 'km',
    sampleValue: '1428.5',
  },
  {
    id: 'avg_speed',
    label: 'Vel. promedio',
    casioLabel: 'VEL PROM',
    unit: 'km/h',
    sampleValue: '23.1',
  },
  {
    id: 'max_speed',
    label: 'Vel. máxima',
    casioLabel: 'VEL MAX',
    unit: 'km/h',
    sampleValue: '41.8',
  },
  {
    id: 'moving_time',
    label: 'Tiempo mov.',
    casioLabel: 'TMR MOV',
    unit: '',
    sampleValue: '01:04:12',
  },
  {
    id: 'elapsed_time',
    label: 'Tiempo total',
    casioLabel: 'TMR TOT',
    unit: '',
    sampleValue: '01:12:40',
  },
  {
    id: 'altitude',
    label: 'Altitud',
    casioLabel: 'ALT',
    unit: 'm',
    sampleValue: '420 m',
  },
  {
    id: 'elevation',
    label: 'Desnivel + / -',
    casioLabel: 'DESN +/-',
    unit: '',
    sampleValue: '+310 / -285 m',
  },
  {
    id: 'grade',
    label: 'Pendiente',
    casioLabel: 'PEND',
    unit: '%',
    sampleValue: '+3.2%',
  },
  {
    id: 'calories',
    label: 'Calorías',
    casioLabel: 'KCAL',
    unit: 'kcal',
    sampleValue: '485',
  },
];

export const ODOMETER_METRICS_MAP: Record<OdometerMetricId, OdometerMetricMeta> =
  ODOMETER_METRICS.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<OdometerMetricId, OdometerMetricMeta>
  );

export interface OdometerLayoutPreset {
  id: Exclude<OdometerLayoutPresetId, 'custom'>;
  name: string;
  description: string;
  heroMetrics: OdometerMetricId[];
  secondaryMetrics: OdometerMetricId[];
}

export const ODOMETER_LAYOUT_PRESETS: OdometerLayoutPreset[] = [
  {
    id: 'standard',
    name: 'Estándar completo',
    description: 'Velocidad y distancia arriba, más todos los datos clave abajo.',
    heroMetrics: ['speed', 'distance'],
    secondaryMetrics: ['moving_time', 'avg_speed', 'max_speed', 'altitude', 'elevation', 'grade', 'total_km'],
  },
  {
    id: 'speed_focus',
    name: 'Velocímetro gigante',
    description: 'Un solo número enorme de velocidad arriba y lo esencial debajo.',
    heroMetrics: ['speed'],
    secondaryMetrics: ['distance', 'avg_speed', 'moving_time', 'total_km'],
  },
  {
    id: 'touring',
    name: 'Ruta y Cicloturismo',
    description: 'Distancia del viaje y Km totales acumulados como protagonistas.',
    heroMetrics: ['distance', 'total_km'],
    secondaryMetrics: ['speed', 'avg_speed', 'moving_time', 'altitude', 'elevation'],
  },
  {
    id: 'training',
    name: 'Entrenamiento / Ritmo',
    description: 'Velocidad actual y promedio arriba para controlar el ritmo.',
    heroMetrics: ['speed', 'avg_speed'],
    secondaryMetrics: ['distance', 'max_speed', 'moving_time', 'grade', 'elevation'],
  },
  {
    id: 'minimal',
    name: 'Minimalista limpio',
    description: 'Solo los 4 datos esenciales para rodar sin distracciones.',
    heroMetrics: ['speed', 'distance'],
    secondaryMetrics: ['moving_time', 'total_km'],
  },
];

export const DEFAULT_ODOMETER_LAYOUT: OdometerLayoutConfig = {
  presetId: 'standard',
  heroMetrics: ['speed', 'distance'],
  secondaryMetrics: ['moving_time', 'avg_speed', 'max_speed', 'altitude', 'elevation', 'grade', 'total_km'],
  baseTotalKm: 0,
};

const VALID_METRIC_IDS = new Set<OdometerMetricId>(ODOMETER_METRICS.map((m) => m.id));

export function normalizeOdometerLayout(raw: unknown): OdometerLayoutConfig {
  if (!raw || typeof raw !== 'object') return DEFAULT_ODOMETER_LAYOUT;
  const obj = raw as Partial<OdometerLayoutConfig>;

  const seen = new Set<OdometerMetricId>();
  const hero: OdometerMetricId[] = [];
  if (Array.isArray(obj.heroMetrics)) {
    for (const id of obj.heroMetrics) {
      if (VALID_METRIC_IDS.has(id) && !seen.has(id) && hero.length < 2) {
        seen.add(id);
        hero.push(id);
      }
    }
  }

  if (hero.length === 0) {
    hero.push('speed');
    seen.add('speed');
  }

  const secondary: OdometerMetricId[] = [];
  if (Array.isArray(obj.secondaryMetrics)) {
    for (const id of obj.secondaryMetrics) {
      if (VALID_METRIC_IDS.has(id) && !seen.has(id)) {
        seen.add(id);
        secondary.push(id);
      }
    }
  }

  const baseTotalKm =
    typeof obj.baseTotalKm === 'number' && Number.isFinite(obj.baseTotalKm) && obj.baseTotalKm >= 0
      ? Math.min(999_999, Math.round(obj.baseTotalKm * 10) / 10)
      : 0;

  const validPresets: OdometerLayoutPresetId[] = [
    'standard',
    'speed_focus',
    'touring',
    'training',
    'minimal',
    'custom',
  ];
  const presetId: OdometerLayoutPresetId =
    obj.presetId && validPresets.includes(obj.presetId) ? obj.presetId : 'custom';

  return {
    presetId,
    heroMetrics: hero,
    secondaryMetrics: secondary,
    baseTotalKm,
  };
}
