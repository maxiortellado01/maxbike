export type ThemePreference = 'auto' | 'light' | 'dark';

export type OdometerThemeId = 'classic' | 'casio' | 'neon' | 'rally' | 'titanium';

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
  | 'grade';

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
