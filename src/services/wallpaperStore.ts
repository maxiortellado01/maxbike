import patagoniaRoadImg from '../assets/images/wallpaper_patagonia_road_1796081601816.jpg';
import gravelForestImg from '../assets/images/wallpaper_gravel_forest_1796081603218.jpg';
import nightAsphaltImg from '../assets/images/wallpaper_night_asphalt_1796081603862.jpg';
import { compressPhotoToDataUrl } from './imageUtils';

export type WallpaperPresetId = 'patagonia_road' | 'gravel_forest' | 'night_asphalt';
export type WallpaperSource = 'none' | 'preset' | 'custom';
export type WallpaperScope = 'all' | 'odometer';

export interface WallpaperConfig {
  source: WallpaperSource;
  presetId: WallpaperPresetId;
  customDataUrl: string | null;
  scope: WallpaperScope;
  dimPct: number; // 20..85 dark contrast overlay %
  blurPx: number; // 0..10 optional soft blur
}

export interface WallpaperPresetMeta {
  id: WallpaperPresetId;
  name: string;
  subtitle: string;
  imageUrl: string;
  fallbackGradient: string;
}

const WALLPAPER_STORAGE_KEY = 'maxbike_app_wallpaper_v1';

export const WALLPAPER_PRESETS: WallpaperPresetMeta[] = [
  {
    id: 'patagonia_road',
    name: 'Ruta Patagónica',
    subtitle: 'Asfalto y cordillera al atardecer',
    imageUrl: patagoniaRoadImg,
    fallbackGradient: 'linear-gradient(160deg, #1e3a5f 0%, #c2410c 55%, #0f172a 100%)',
  },
  {
    id: 'gravel_forest',
    name: 'Sendero del Bosque',
    subtitle: 'Gravel matutino entre pinos',
    imageUrl: gravelForestImg,
    fallbackGradient: 'linear-gradient(160deg, #1e293b 0%, #14532d 55%, #090e17 100%)',
  },
  {
    id: 'night_asphalt',
    name: 'Asfalto Nocturno',
    subtitle: 'Noche estrellada ideal para OLED',
    imageUrl: nightAsphaltImg,
    fallbackGradient: 'linear-gradient(160deg, #020617 0%, #1e293b 65%, #7c2d12 100%)',
  },
];

export const DEFAULT_WALLPAPER_CONFIG: WallpaperConfig = {
  source: 'none',
  presetId: 'patagonia_road',
  customDataUrl: null,
  scope: 'all',
  dimPct: 55,
  blurPx: 0,
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function loadWallpaperConfig(): WallpaperConfig {
  try {
    const raw = localStorage.getItem(WALLPAPER_STORAGE_KEY);
    if (!raw) return DEFAULT_WALLPAPER_CONFIG;
    const parsed = JSON.parse(raw) as Partial<WallpaperConfig>;
    const validPreset = WALLPAPER_PRESETS.some((p) => p.id === parsed.presetId)
      ? (parsed.presetId as WallpaperPresetId)
      : 'patagonia_road';
    const source: WallpaperSource =
      parsed.source === 'preset' || parsed.source === 'custom' ? parsed.source : 'none';
    const customDataUrl =
      typeof parsed.customDataUrl === 'string' && parsed.customDataUrl.startsWith('data:image/')
        ? parsed.customDataUrl
        : null;

    return {
      source: source === 'custom' && !customDataUrl ? 'none' : source,
      presetId: validPreset,
      customDataUrl,
      scope: parsed.scope === 'odometer' ? 'odometer' : 'all',
      dimPct: typeof parsed.dimPct === 'number' ? clamp(Math.round(parsed.dimPct), 20, 85) : 55,
      blurPx: typeof parsed.blurPx === 'number' ? clamp(Math.round(parsed.blurPx), 0, 10) : 0,
    };
  } catch {
    return DEFAULT_WALLPAPER_CONFIG;
  }
}

export function saveWallpaperConfig(config: WallpaperConfig): boolean {
  try {
    localStorage.setItem(WALLPAPER_STORAGE_KEY, JSON.stringify(config));
    return true;
  } catch {
    // If custom image exceeded storage quota, keep metadata without crashing
    try {
      const stripped: WallpaperConfig = { ...config, source: 'none', customDataUrl: null };
      localStorage.setItem(WALLPAPER_STORAGE_KEY, JSON.stringify(stripped));
    } catch {
      // Ignore secondary storage error
    }
    return false;
  }
}

export function resolveWallpaperImageUrl(config: WallpaperConfig): string | null {
  if (config.source === 'none') return null;
  if (config.source === 'custom') return config.customDataUrl;
  const preset = WALLPAPER_PRESETS.find((p) => p.id === config.presetId);
  return preset ? preset.imageUrl : null;
}

export async function processCustomWallpaperFile(file: File): Promise<string> {
  // Compress to <= 260 KB JPEG so it loads instantaneously and fits safely in local offline storage
  return compressPhotoToDataUrl(file, 260_000);
}
