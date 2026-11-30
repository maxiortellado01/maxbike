export type ThemePreference = 'auto' | 'light' | 'dark';

export type OdometerThemeId =
  | 'classic'
  | 'oled_eco'
  | 'casio'
  | 'casio_amber'
  | 'night_red'
  | 'neon'
  | 'rally'
  | 'titanium'
  | 'garmin_solar'
  | 'sunset_strava';

export type OdometerMetricId =
  | 'speed'
  | 'distance'
  | 'total_km'
  | 'avg_speed'
  | 'max_speed'
  | 'moving_time'
  | 'elapsed_time'
  | 'altitude'
  | 'elevation'
  | 'grade'
  | 'calories';

export type TrackColorMode = 'solid' | 'speed' | 'grade';

export type TurnDirection =
  | 'straight'
  | 'slight_left'
  | 'left'
  | 'sharp_left'
  | 'slight_right'
  | 'right'
  | 'sharp_right'
  | 'uturn'
  | 'roundabout'
  | 'arrive';

export interface RouteTurnCue {
  lat: number;
  lng: number;
  pointIndex: number;
  direction: TurnDirection;
  instruction: string;
  streetName?: string;
}

export type RoutePlanMode = 'bike' | 'direct';

export interface GuidePoint {
  lat: number;
  lng: number;
  ele?: number;
}

export interface GuideRoute {
  id: string;
  name: string;
  points: GuidePoint[];
  waypoints?: GuidePoint[];
  turns?: RouteTurnCue[];
  totalDistanceMeters: number;
  source: 'gpx' | 'history' | 'planned';
  loadedAt: number;
}

export interface PlannedRoute {
  id: string;
  ownerId: string;
  name: string;
  mode: RoutePlanMode;
  waypoints: GuidePoint[];
  points: GuidePoint[];
  turns: RouteTurnCue[];
  totalDistanceMeters: number;
  estimatedMinutes: number;
  elevationGainM?: number;
  createdAtMs: number;
  updatedAtMs: number;
  synced: boolean;
}

export interface RideReminderBanner {
  kind: 'hydration' | 'nutrition';
  title: string;
  detail: string;
  triggeredAt: number;
}

export interface NextTurnCueStatus {
  direction: TurnDirection;
  instruction: string;
  distanceMeters: number;
  cueIndex: number;
}

export interface GuideNavigationStatus {
  offRouteMeters: number;
  isOffRoute: boolean;
  remainingMeters: number;
  progressPct: number;
  nextTurn?: NextTurnCueStatus | null;
}

export type BikeType = 'ruta' | 'mtb' | 'gravel' | 'urbana';

export interface BikeMaintenanceItem {
  id: string;
  name: string;
  intervalKm: number;
  lastServiceKm: number;
  lastServiceAt?: number;
}

export interface BikeProfile {
  id: string;
  name: string;
  type: BikeType;
  weightKg: number;
  baseKm: number;
  components: BikeMaintenanceItem[];
}

export interface BikeGarageConfig {
  bikeName: string;
  components: BikeMaintenanceItem[];
  activeBikeId?: string;
  bikes?: BikeProfile[];
}

export type CustomMapMarkerCategory = 'water' | 'shop' | 'danger' | 'viewpoint' | 'rest';

export interface CustomMapMarker {
  id: string;
  ownerId: string;
  name: string;
  category: CustomMapMarkerCategory;
  note: string;
  lat: number;
  lng: number;
  createdAtMs: number;
  updatedAtMs: number;
  synced: boolean;
}

export type RideTerrainTag = 'ruta' | 'rural' | 'mtb' | 'urbano';

export interface RiderPreferences {
  riderWeightKg: number;
  bikeWeightKg: number;
  voiceEnabled: boolean;
  voiceIntervalKm: 1 | 2 | 5 | 10;
  hydrationEnabled: boolean;
  hydrationIntervalMin: 15 | 20 | 30 | 45;
  nutritionIntervalMin: 0 | 30 | 45 | 60;
  weeklyGoalKm: number;
  monthlyGoalKm: number;
  sosContactName: string;
  sosPhone: string;
  sosMessage: string;
  trackColorMode: TrackColorMode;
  syncPhotosToFirebase?: boolean;
}

export type OdometerLayoutPresetId =
  | 'standard'
  | 'speed_focus'
  | 'touring'
  | 'training'
  | 'minimal'
  | 'custom';

export interface OdometerLayoutConfig {
  presetId: OdometerLayoutPresetId;
  heroMetrics: OdometerMetricId[]; // 1 or 2 metrics
  secondaryMetrics: OdometerMetricId[]; // 0..N ordered metrics
  baseTotalKm: number; // Optional starting odometer mileage prior to using the app
}

export interface SyncedUserSettings {
  clientUpdatedAtMs: number;
  odometerTheme: OdometerThemeId;
  batterySaverMode: boolean;
  odometerLayout: OdometerLayoutConfig;
  riderPrefs: RiderPreferences;
  bikeGarage: BikeGarageConfig;
}

export type MapLayerStyle = 'standard' | 'topo';

export type AppTab = 'odometer' | 'map' | 'history' | 'weather' | 'settings';

export interface TrackPoint {
  lat: number;
  lng: number;
  ele: number;
  ts: number;
  spd: number; // km/h
  acc?: number; // meters
}

export interface RidePhoto {
  id: string;
  ownerId: string;
  rideId: string;
  lat: number;
  lng: number;
  altitudeM: number;
  caption: string;
  dataUrl: string;
  capturedAt: number;
  mediaType?: 'photo' | 'video';
  durationSec?: number;
  driveFileId?: string;
  mimeType?: string;
}

export interface Ride {
  id: string;
  ownerId: string;
  title: string;
  region: string;
  startedAt: number;
  endedAt: number;
  distanceMeters: number;
  elapsedSeconds: number;
  movingSeconds: number;
  avgSpeedKmh: number;
  maxSpeedKmh: number;
  elevationGainM: number;
  elevationLossM: number;
  minAltitudeM: number;
  maxAltitudeM: number;
  photoCount: number;
  weatherSummary: string;
  terrainTag?: RideTerrainTag;
  notes?: string;
  bikeId?: string;
  bikeName?: string;
  trackPoints: TrackPoint[];
  synced: boolean;
  createdAtMs: number;
  driveFolderId?: string;
  driveSyncedAt?: number;
}

export interface WeatherAlert {
  id: string;
  type: 'rain' | 'storm' | 'wind' | 'gust';
  severity: 'info' | 'warning' | 'danger';
  title: string;
  detail: string;
  valueLabel: string;
}

export interface HourlyForecastPoint {
  timeIso: string;
  hourLabel: string;
  temperatureC: number;
  precipMm: number;
  precipProb: number;
  windKmh: number;
  gustKmh: number;
  weatherCode: number;
  cape: number;
}

export interface WeatherSnapshot {
  lat: number;
  lng: number;
  fetchedAt: number;
  temperatureC: number;
  apparentTempC: number;
  humidityPct: number;
  precipMm: number;
  windKmh: number;
  windDirectionDeg: number;
  gustKmh: number;
  weatherCode: number;
  conditionLabel: string;
  alerts: WeatherAlert[];
  hourly: HourlyForecastPoint[];
  fromCache?: boolean;
}

export interface ArgentinaRegionDef {
  id: string;
  name: string;
  category: 'national' | 'province' | 'local';
  subtitle: string;
  bbox: [number, number, number, number]; // [south, west, north, east]
  minZoom: number;
  maxZoom: number;
}

export interface DownloadedRegionMeta {
  regionId: string;
  name: string;
  layer: MapLayerStyle;
  tileCount: number;
  sizeBytes: number;
  downloadedAt: number;
}
