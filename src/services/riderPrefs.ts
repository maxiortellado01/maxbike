import type {
  BikeGarageConfig,
  BikeMaintenanceItem,
  BikeProfile,
  BikeType,
  CustomMapMarkerCategory,
  GuideRoute,
  Ride,
  RiderPreferences,
  RideTerrainTag,
  TrackColorMode,
} from '../types/ride';

const RIDER_PREFS_KEY = 'maxbike_rider_prefs_v1';
const BIKE_GARAGE_KEY = 'maxbike_bike_garage_v1';
const ACTIVE_GUIDE_KEY = 'maxbike_active_gpx_guide_v1';
const SETTINGS_UPDATED_AT_KEY = 'maxbike_settings_updated_at_v1';

export const BIKE_TYPE_LABELS: Record<BikeType, string> = {
  ruta: 'Rutera',
  mtb: 'MTB',
  gravel: 'Gravel / Rural',
  urbana: 'Urbana',
};

export const RIDE_TERRAIN_OPTIONS: { id: RideTerrainTag; label: string }[] = [
  { id: 'ruta', label: 'Ruta' },
  { id: 'rural', label: 'Rural / Gravel' },
  { id: 'mtb', label: 'MTB' },
  { id: 'urbano', label: 'Urbano' },
];

export const CUSTOM_MARKER_META: Record<
  CustomMapMarkerCategory,
  { label: string; shortLabel: string; color: string; badgeChar: string }
> = {
  water: { label: 'Agua potable', shortLabel: 'Agua', color: '#0284C7', badgeChar: 'A' },
  shop: { label: 'Bicicletería / Auxilio', shortLabel: 'Taller', color: '#16A34A', badgeChar: 'T' },
  danger: { label: 'Peligro / Pozo / Tramo', shortLabel: 'Alerta', color: '#DC2626', badgeChar: '!' },
  viewpoint: { label: 'Mirador / Paisaje', shortLabel: 'Mirador', color: '#9333EA', badgeChar: 'M' },
  rest: { label: 'Descanso / Almacén', shortLabel: 'Parada', color: '#D97706', badgeChar: 'P' },
};

export const DEFAULT_RIDER_PREFS: RiderPreferences = {
  riderWeightKg: 75,
  bikeWeightKg: 11,
  voiceEnabled: false,
  voiceIntervalKm: 5,
  hydrationEnabled: false,
  hydrationIntervalMin: 20,
  nutritionIntervalMin: 45,
  weeklyGoalKm: 80,
  monthlyGoalKm: 300,
  sosContactName: '',
  sosPhone: '',
  sosMessage: '¡Hola! Necesito ayuda con la bici. Te comparto mi ubicación GPS actual:',
  trackColorMode: 'solid',
  syncPhotosToFirebase: false,
};

export const DEFAULT_MAINTENANCE_ITEMS: BikeMaintenanceItem[] = [
  { id: 'maint_lube', name: 'Lubricar cadena', intervalKm: 200, lastServiceKm: 0 },
  { id: 'maint_clean', name: 'Limpieza de transmisión', intervalKm: 500, lastServiceKm: 0 },
  { id: 'maint_tires', name: 'Control de cubiertas y presión', intervalKm: 1000, lastServiceKm: 0 },
  { id: 'maint_brakes', name: 'Pastillas / zapatas y service general', intervalKm: 2500, lastServiceKm: 0 },
  { id: 'maint_chain', name: 'Reemplazo de cadena', intervalKm: 3000, lastServiceKm: 0 },
];

export function createDefaultBikeProfile(
  id: string,
  name: string,
  type: BikeType = 'ruta',
  weightKg = 11,
  baseKm = 0
): BikeProfile {
  const safeBase = Math.max(0, Math.min(999_999, Math.round(baseKm * 10) / 10));
  return {
    id: id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'bike_default',
    name: (name.trim() || 'Mi Bicicleta').slice(0, 50),
    type,
    weightKg: Math.max(5, Math.min(40, Math.round(weightKg * 10) / 10)),
    baseKm: safeBase,
    components: DEFAULT_MAINTENANCE_ITEMS.map((item) => ({
      ...item,
      lastServiceKm: Math.round(safeBase),
    })),
  };
}

const DEFAULT_BIKE_PROFILE: BikeProfile = createDefaultBikeProfile(
  'bike_default',
  'Mi Bicicleta',
  'ruta',
  11,
  0
);

export const DEFAULT_BIKE_GARAGE: BikeGarageConfig = {
  bikeName: DEFAULT_BIKE_PROFILE.name,
  components: DEFAULT_BIKE_PROFILE.components,
  activeBikeId: DEFAULT_BIKE_PROFILE.id,
  bikes: [DEFAULT_BIKE_PROFILE],
};

const VALID_INTERVALS = new Set<number>([1, 2, 5, 10]);
const VALID_HYDRATION_INTERVALS = new Set<number>([15, 20, 30, 45]);
const VALID_NUTRITION_INTERVALS = new Set<number>([0, 30, 45, 60]);
const VALID_COLOR_MODES = new Set<TrackColorMode>(['solid', 'speed', 'grade']);
const VALID_BIKE_TYPES = new Set<BikeType>(['ruta', 'mtb', 'gravel', 'urbana']);

export function sanitizeRiderPrefs(raw: unknown): RiderPreferences {
  if (!raw || typeof raw !== 'object') return DEFAULT_RIDER_PREFS;
  const parsed = raw as Partial<RiderPreferences>;
  return {
    riderWeightKg:
      typeof parsed.riderWeightKg === 'number' && parsed.riderWeightKg >= 30 && parsed.riderWeightKg <= 200
        ? Math.round(parsed.riderWeightKg)
        : DEFAULT_RIDER_PREFS.riderWeightKg,
    bikeWeightKg:
      typeof parsed.bikeWeightKg === 'number' && parsed.bikeWeightKg >= 5 && parsed.bikeWeightKg <= 40
        ? Math.round(parsed.bikeWeightKg * 10) / 10
        : DEFAULT_RIDER_PREFS.bikeWeightKg,
    voiceEnabled: Boolean(parsed.voiceEnabled),
    voiceIntervalKm: VALID_INTERVALS.has(Number(parsed.voiceIntervalKm))
      ? (Number(parsed.voiceIntervalKm) as 1 | 2 | 5 | 10)
      : 5,
    hydrationEnabled: Boolean(parsed.hydrationEnabled),
    hydrationIntervalMin: VALID_HYDRATION_INTERVALS.has(Number(parsed.hydrationIntervalMin))
      ? (Number(parsed.hydrationIntervalMin) as 15 | 20 | 30 | 45)
      : 20,
    nutritionIntervalMin: VALID_NUTRITION_INTERVALS.has(Number(parsed.nutritionIntervalMin))
      ? (Number(parsed.nutritionIntervalMin) as 0 | 30 | 45 | 60)
      : 45,
    weeklyGoalKm:
      typeof parsed.weeklyGoalKm === 'number' && Number.isFinite(parsed.weeklyGoalKm) && parsed.weeklyGoalKm >= 0
        ? Math.min(2000, Math.round(parsed.weeklyGoalKm))
        : DEFAULT_RIDER_PREFS.weeklyGoalKm,
    monthlyGoalKm:
      typeof parsed.monthlyGoalKm === 'number' && Number.isFinite(parsed.monthlyGoalKm) && parsed.monthlyGoalKm >= 0
        ? Math.min(10000, Math.round(parsed.monthlyGoalKm))
        : DEFAULT_RIDER_PREFS.monthlyGoalKm,
    sosContactName: typeof parsed.sosContactName === 'string' ? parsed.sosContactName.slice(0, 60) : '',
    sosPhone: typeof parsed.sosPhone === 'string' ? parsed.sosPhone.slice(0, 32) : '',
    sosMessage:
      typeof parsed.sosMessage === 'string' && parsed.sosMessage.trim().length > 0
        ? parsed.sosMessage.slice(0, 240)
        : DEFAULT_RIDER_PREFS.sosMessage,
    trackColorMode:
      parsed.trackColorMode && VALID_COLOR_MODES.has(parsed.trackColorMode)
        ? parsed.trackColorMode
        : 'solid',
    syncPhotosToFirebase: Boolean(parsed.syncPhotosToFirebase),
  };
}

export function loadRiderPrefs(): RiderPreferences {
  try {
    const raw = localStorage.getItem(RIDER_PREFS_KEY);
    if (!raw) return DEFAULT_RIDER_PREFS;
    return sanitizeRiderPrefs(JSON.parse(raw));
  } catch {
    return DEFAULT_RIDER_PREFS;
  }
}

export function saveRiderPrefs(prefs: RiderPreferences): void {
  try {
    localStorage.setItem(RIDER_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

function sanitizeMaintenanceList(rawList: unknown): BikeMaintenanceItem[] {
  if (!Array.isArray(rawList)) return DEFAULT_MAINTENANCE_ITEMS.map((i) => ({ ...i }));
  return rawList
    .filter(
      (c): c is BikeMaintenanceItem =>
        Boolean(c && typeof c.id === 'string' && typeof c.name === 'string' && typeof c.intervalKm === 'number')
    )
    .slice(0, 30)
    .map((c, idx) => {
      const cleanId = c.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || `maint_${idx}`;
      const cleanName = (c.name.trim() || 'Mantenimiento').slice(0, 70);
      return {
        id: cleanId,
        name: cleanName,
        intervalKm: Math.max(20, Math.min(50_000, Math.round(c.intervalKm))),
        lastServiceKm: Math.max(0, Math.min(999_999, Math.round((c.lastServiceKm || 0) * 10) / 10)),
        lastServiceAt:
          typeof c.lastServiceAt === 'number' && c.lastServiceAt > 0
            ? Math.round(c.lastServiceAt)
            : undefined,
      };
    });
}

export function sanitizeBikeGarage(raw: unknown): BikeGarageConfig {
  if (!raw || typeof raw !== 'object') return DEFAULT_BIKE_GARAGE;
  const parsed = raw as Partial<BikeGarageConfig>;
  const legacyItems = sanitizeMaintenanceList(parsed.components);
  const legacyName =
    typeof parsed.bikeName === 'string' && parsed.bikeName.trim()
      ? parsed.bikeName.trim().slice(0, 50)
      : DEFAULT_BIKE_GARAGE.bikeName;

  let bikes: BikeProfile[] = [];
  if (Array.isArray(parsed.bikes) && parsed.bikes.length > 0) {
    bikes = parsed.bikes
      .filter((b): b is BikeProfile => Boolean(b && typeof b.id === 'string' && typeof b.name === 'string'))
      .slice(0, 10)
      .map((b, idx) => ({
        id: b.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || `bike_${idx}`,
        name: (b.name.trim() || `Bici ${idx + 1}`).slice(0, 50),
        type: b.type && VALID_BIKE_TYPES.has(b.type) ? b.type : 'ruta',
        weightKg:
          typeof b.weightKg === 'number' && Number.isFinite(b.weightKg)
            ? Math.max(5, Math.min(40, Math.round(b.weightKg * 10) / 10))
            : 11,
        baseKm:
          typeof b.baseKm === 'number' && Number.isFinite(b.baseKm)
            ? Math.max(0, Math.min(999_999, Math.round(b.baseKm * 10) / 10))
            : 0,
        components: sanitizeMaintenanceList(b.components),
      }));
  }

  if (bikes.length === 0) {
    bikes = [
      {
        id: 'bike_default',
        name: legacyName,
        type: 'ruta',
        weightKg: 11,
        baseKm: 0,
        components: legacyItems,
      },
    ];
  }

  const activeBike =
    bikes.find((b) => b.id === parsed.activeBikeId) || bikes[0];

  return {
    bikeName: activeBike.name,
    components: activeBike.components,
    activeBikeId: activeBike.id,
    bikes,
  };
}

export function getNormalizedBikes(garage: BikeGarageConfig): BikeProfile[] {
  if (Array.isArray(garage.bikes) && garage.bikes.length > 0) {
    return garage.bikes;
  }
  return [
    {
      id: garage.activeBikeId || 'bike_default',
      name: garage.bikeName || 'Mi Bicicleta',
      type: 'ruta',
      weightKg: 11,
      baseKm: 0,
      components: garage.components || DEFAULT_MAINTENANCE_ITEMS,
    },
  ];
}

export function getActiveBike(garage: BikeGarageConfig): BikeProfile {
  const bikes = getNormalizedBikes(garage);
  return bikes.find((b) => b.id === garage.activeBikeId) || bikes[0];
}

export function syncGarageWithBikes(bikes: BikeProfile[], activeBikeId: string): BikeGarageConfig {
  const safeList = bikes.length > 0 ? bikes.slice(0, 10) : [DEFAULT_BIKE_PROFILE];
  const active = safeList.find((b) => b.id === activeBikeId) || safeList[0];
  return {
    bikeName: active.name,
    components: active.components,
    activeBikeId: active.id,
    bikes: safeList,
  };
}

export function computeBikeTotalKm(
  bike: BikeProfile,
  rides: Ride[],
  garage: BikeGarageConfig,
  activeRideDistanceMeters = 0,
  legacyBaseTotalKm = 0
): number {
  const bikes = getNormalizedBikes(garage);
  const defaultBikeId = bikes[0]?.id;
  const activeBikeId = getActiveBike(garage).id;

  const historyMeters = rides.reduce((sum, r) => {
    if (r.bikeId) {
      return r.bikeId === bike.id ? sum + (r.distanceMeters || 0) : sum;
    }
    // Attribute legacy untagged rides to the primary/default bike
    return bike.id === defaultBikeId ? sum + (r.distanceMeters || 0) : sum;
  }, 0);

  const liveMeters = bike.id === activeBikeId ? activeRideDistanceMeters : 0;
  const effectiveBaseKm =
    bike.baseKm > 0
      ? bike.baseKm
      : bike.id === defaultBikeId && bikes.length === 1
        ? legacyBaseTotalKm
        : 0;

  return effectiveBaseKm + (historyMeters + liveMeters) / 1000;
}

export function loadBikeGarage(initialTotalKm = 0): BikeGarageConfig {
  try {
    const raw = localStorage.getItem(BIKE_GARAGE_KEY);
    if (!raw) {
      const seededKm = Math.max(0, Math.round(initialTotalKm));
      const seededBike = createDefaultBikeProfile('bike_default', 'Mi Bicicleta', 'ruta', 11, seededKm);
      return syncGarageWithBikes([seededBike], seededBike.id);
    }
    return sanitizeBikeGarage(JSON.parse(raw));
  } catch {
    return DEFAULT_BIKE_GARAGE;
  }
}

export function saveBikeGarage(garage: BikeGarageConfig): void {
  try {
    localStorage.setItem(BIKE_GARAGE_KEY, JSON.stringify(garage));
  } catch {
    // Ignore storage quota errors
  }
}

const SETTINGS_OWNER_UID_KEY = 'maxbike_settings_owner_uid_v1';

export function getLocalSettingsUpdatedAtMs(): number {
  try {
    const raw = localStorage.getItem(SETTINGS_UPDATED_AT_KEY);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : 0;
  } catch {
    return 0;
  }
}

export function setLocalSettingsUpdatedAtMs(ts: number): void {
  try {
    localStorage.setItem(SETTINGS_UPDATED_AT_KEY, String(Math.max(0, Math.round(ts))));
  } catch {
    // Ignore storage quota errors
  }
}

export function getLocalSettingsOwnerUid(): string | null {
  try {
    return localStorage.getItem(SETTINGS_OWNER_UID_KEY) || null;
  } catch {
    return null;
  }
}

export function setLocalSettingsOwnerUid(uid: string | null): void {
  try {
    if (!uid) {
      localStorage.removeItem(SETTINGS_OWNER_UID_KEY);
    } else {
      localStorage.setItem(SETTINGS_OWNER_UID_KEY, uid);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function loadActiveGuideRoute(): GuideRoute | null {
  try {
    const raw = localStorage.getItem(ACTIVE_GUIDE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GuideRoute;
    if (!parsed || !Array.isArray(parsed.points) || parsed.points.length < 2) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveActiveGuideRoute(guide: GuideRoute | null): void {
  try {
    if (!guide) {
      localStorage.removeItem(ACTIVE_GUIDE_KEY);
    } else {
      localStorage.setItem(ACTIVE_GUIDE_KEY, JSON.stringify(guide));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function getMaintenanceSummaryForComponents(
  components: BikeMaintenanceItem[],
  currentTotalKm: number
) {
  const items = components.map((item) => {
    const kmSinceService = Math.max(0, currentTotalKm - item.lastServiceKm);
    const remainingKm = item.intervalKm - kmSinceService;
    const wearPct = Math.min(100, Math.round((kmSinceService / Math.max(1, item.intervalKm)) * 100));
    const status: 'ok' | 'soon' | 'overdue' =
      remainingKm <= 0 ? 'overdue' : wearPct >= 80 ? 'soon' : 'ok';
    return {
      ...item,
      kmSinceService: Math.round(kmSinceService),
      remainingKm: Math.round(remainingKm),
      wearPct,
      status,
    };
  });

  const overdueCount = items.filter((i) => i.status === 'overdue').length;
  const soonCount = items.filter((i) => i.status === 'soon').length;
  return { items, overdueCount, soonCount };
}

export function getMaintenanceSummary(garage: BikeGarageConfig, currentTotalKm: number) {
  return getMaintenanceSummaryForComponents(getActiveBike(garage).components, currentTotalKm);
}

export function getAllBikesOverdueCount(
  garage: BikeGarageConfig,
  rides: Ride[],
  activeRideDistanceMeters = 0,
  legacyBaseTotalKm = 0
): number {
  const bikes = getNormalizedBikes(garage);
  return bikes.reduce((sum, bike) => {
    const km = computeBikeTotalKm(bike, rides, garage, activeRideDistanceMeters, legacyBaseTotalKm);
    return sum + getMaintenanceSummaryForComponents(bike.components, km).overdueCount;
  }, 0);
}
