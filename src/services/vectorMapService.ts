import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import * as maplibregl from 'maplibre-gl';
import { FileSource, PMTiles, Protocol, type RangeResponse, type Source } from 'pmtiles';
import type { MapLayerStyle } from '../types/ride';

export const ARGENTINA_PMTILES_FILENAME = 'argentina.pmtiles';
export const ARGENTINA_PMTILES_KEY = 'argentina-offline';
export const ARGENTINA_PMTILES_RELEASE_URL =
  'https://github.com/maxiortellado01/maxbike/releases/download/maps-argentina/argentina.pmtiles';

export type PoiFilterCategory = 'all' | 'bicycle' | 'fuel' | 'food' | 'water_health';

export interface VectorMapStatus {
  available: boolean;
  sourceKind: 'android' | 'opfs' | 'none';
  sizeBytes: number;
  partialBytes: number;
  downloading: boolean;
  modifiedAt: number;
}

export interface VectorDownloadProgress {
  status: 'downloading' | 'completed' | 'cancelled' | 'error';
  fileName: string;
  bytesDownloaded: number;
  totalBytes: number;
  percent: number;
}

interface VectorMapNativePlugin {
  getMapStatus(options: { fileName: string }): Promise<{
    fileName: string;
    exists: boolean;
    sizeBytes: number;
    modifiedAt: number;
    partialBytes: number;
    downloading: boolean;
  }>;
  deleteMap(options: { fileName: string }): Promise<{ deleted: boolean }>;
  cancelDownload(): Promise<{ cancelled: boolean }>;
  downloadMap(options: { url: string; fileName: string }): Promise<{
    cancelled?: boolean;
    fileName?: string;
    sizeBytes?: number;
    bytesDownloaded?: number;
  }>;
  readRange(options: { fileName: string; offset: number; length: number }): Promise<{
    dataBase64: string;
    bytesRead: number;
  }>;
  writeChunk(options: {
    fileName: string;
    dataBase64: string;
    append: boolean;
    finalize: boolean;
  }): Promise<{ sizeBytes: number; finalized: boolean }>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (data: VectorDownloadProgress) => void
  ): Promise<PluginListenerHandle>;
}

const VectorMapNative = registerPlugin<VectorMapNativePlugin>('VectorMap');

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  if (!b64) return new ArrayBuffer(0);
  const binary = atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

class AndroidPMTilesSource implements Source {
  private fileName: string;

  constructor(fileName: string) {
    this.fileName = fileName;
  }

  getKey(): string {
    return ARGENTINA_PMTILES_KEY;
  }

  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    const res = await VectorMapNative.readRange({
      fileName: this.fileName,
      offset,
      length,
    });
    return {
      data: base64ToArrayBuffer(res.dataBase64),
    };
  }
}

class OpfsKeyedFileSource extends FileSource {
  override getKey(): string {
    return ARGENTINA_PMTILES_KEY;
  }
}

let protocolRegistered = false;
let workerConfigured = false;
let sharedProtocol: Protocol | null = null;

export function ensurePMTilesProtocol(): Protocol {
  if (!workerConfigured && typeof window !== 'undefined') {
    const workerUrl = `${window.location.origin}/map-assets/maplibre-gl-worker.js`;
    maplibregl.setWorkerUrl(workerUrl);
    workerConfigured = true;
  }
  if (!sharedProtocol) {
    sharedProtocol = new Protocol({ metadata: false });
  }
  if (!protocolRegistered) {
    maplibregl.addProtocol('pmtiles', sharedProtocol.tile);
    protocolRegistered = true;
  }
  return sharedProtocol;
}

export function notifyVectorMapUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('maxbike-vectormap-updated'));
  }
}

async function getOpfsMapsDir(create: boolean): Promise<FileSystemDirectoryHandle | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) return null;
  try {
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle('maps', { create });
  } catch {
    return null;
  }
}

export async function getVectorMapStatus(): Promise<VectorMapStatus> {
  if (Capacitor.isNativePlatform()) {
    try {
      const res = await VectorMapNative.getMapStatus({ fileName: ARGENTINA_PMTILES_FILENAME });
      return {
        available: !!res.exists && res.sizeBytes > 0,
        sourceKind: res.exists && res.sizeBytes > 0 ? 'android' : 'none',
        sizeBytes: res.sizeBytes || 0,
        partialBytes: res.partialBytes || 0,
        downloading: !!res.downloading,
        modifiedAt: res.modifiedAt || 0,
      };
    } catch {
      return {
        available: false,
        sourceKind: 'none',
        sizeBytes: 0,
        partialBytes: 0,
        downloading: false,
        modifiedAt: 0,
      };
    }
  }

  const dir = await getOpfsMapsDir(false);
  if (dir) {
    try {
      const handle = await dir.getFileHandle(ARGENTINA_PMTILES_FILENAME, { create: false });
      const file = await handle.getFile();
      if (file.size > 0) {
        return {
          available: true,
          sourceKind: 'opfs',
          sizeBytes: file.size,
          partialBytes: 0,
          downloading: false,
          modifiedAt: file.lastModified,
        };
      }
    } catch {
      // Not stored yet
    }
  }

  return {
    available: false,
    sourceKind: 'none',
    sizeBytes: 0,
    partialBytes: 0,
    downloading: false,
    modifiedAt: 0,
  };
}

export async function mountOfflineVectorArchive(): Promise<boolean> {
  const protocol = ensurePMTilesProtocol();
  const status = await getVectorMapStatus();
  if (!status.available) {
    protocol.tiles.delete(ARGENTINA_PMTILES_KEY);
    return false;
  }

  if (status.sourceKind === 'android') {
    const archive = new PMTiles(new AndroidPMTilesSource(ARGENTINA_PMTILES_FILENAME));
    try {
      await archive.getHeader();
      protocol.add(archive);
      return true;
    } catch {
      protocol.tiles.delete(ARGENTINA_PMTILES_KEY);
      return false;
    }
  }

  if (status.sourceKind === 'opfs') {
    const dir = await getOpfsMapsDir(false);
    if (!dir) return false;
    try {
      const handle = await dir.getFileHandle(ARGENTINA_PMTILES_FILENAME, { create: false });
      const file = await handle.getFile();
      const archive = new PMTiles(new OpfsKeyedFileSource(file));
      await archive.getHeader();
      protocol.add(archive);
      return true;
    } catch {
      protocol.tiles.delete(ARGENTINA_PMTILES_KEY);
      return false;
    }
  }

  return false;
}

export async function downloadArgentinaVectorMap(
  url: string,
  onProgress: (p: VectorDownloadProgress) => void
): Promise<{ cancelled: boolean; sizeBytes: number }> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error(
      'La descarga directa del paquete nacional completo (700+ MB) corre desde la app APK en Android. En navegador web podés importar un archivo .pmtiles local o navegar con el mapa vectorial online.'
    );
  }

  const listener = await VectorMapNative.addListener('downloadProgress', (ev) => {
    onProgress(ev);
  });

  try {
    const res = await VectorMapNative.downloadMap({
      url: url.trim(),
      fileName: ARGENTINA_PMTILES_FILENAME,
    });
    if (!res.cancelled) {
      await mountOfflineVectorArchive();
      notifyVectorMapUpdated();
    }
    return {
      cancelled: !!res.cancelled,
      sizeBytes: res.sizeBytes || 0,
    };
  } finally {
    await listener.remove();
  }
}

export async function cancelArgentinaVectorMapDownload(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await VectorMapNative.cancelDownload();
  }
}

export async function importLocalPMTilesFile(
  file: File,
  onProgress?: (bytesWritten: number, totalBytes: number) => void
): Promise<number> {
  if (!file.name.toLowerCase().endsWith('.pmtiles')) {
    throw new Error('Seleccioná un archivo válido con extensión .pmtiles');
  }

  // Validate PMTiles magic header ("PMTiles" = 7 bytes) before writing whole archive
  const headBuf = await file.slice(0, 7).arrayBuffer();
  const magic = new TextDecoder().decode(headBuf);
  if (magic !== 'PMTiles') {
    throw new Error('El archivo seleccionado no tiene un encabezado PMTiles válido.');
  }

  if (Capacitor.isNativePlatform()) {
    const chunkSize = 1024 * 1024; // 1 MB chunks to keep WebView memory flat
    let offset = 0;
    let index = 0;
    while (offset < file.size) {
      const end = Math.min(offset + chunkSize, file.size);
      const buf = await file.slice(offset, end).arrayBuffer();
      const base64 = uint8ToBase64(new Uint8Array(buf));
      const finalize = end >= file.size;
      await VectorMapNative.writeChunk({
        fileName: ARGENTINA_PMTILES_FILENAME,
        dataBase64: base64,
        append: index > 0,
        finalize,
      });
      offset = end;
      index++;
      onProgress?.(offset, file.size);
    }
    await mountOfflineVectorArchive();
    notifyVectorMapUpdated();
    return file.size;
  }

  const dir = await getOpfsMapsDir(true);
  if (!dir) {
    throw new Error('Tu navegador no soporta almacenamiento local OPFS para archivos grandes.');
  }

  const handle = await dir.getFileHandle(ARGENTINA_PMTILES_FILENAME, { create: true });
  const writable = await handle.createWritable();
  const chunkSize = 4 * 1024 * 1024;
  let offset = 0;
  try {
    while (offset < file.size) {
      const end = Math.min(offset + chunkSize, file.size);
      const slice = file.slice(offset, end);
      await writable.write(slice);
      offset = end;
      onProgress?.(offset, file.size);
    }
    await writable.close();
  } catch (err) {
    await writable.abort();
    throw err;
  }

  await mountOfflineVectorArchive();
  notifyVectorMapUpdated();
  return file.size;
}

export async function deleteOfflineVectorMap(): Promise<void> {
  if (sharedProtocol) {
    sharedProtocol.tiles.delete(ARGENTINA_PMTILES_KEY);
  }
  if (Capacitor.isNativePlatform()) {
    await VectorMapNative.deleteMap({ fileName: ARGENTINA_PMTILES_FILENAME });
    notifyVectorMapUpdated();
    return;
  }
  const dir = await getOpfsMapsDir(false);
  if (dir) {
    try {
      await dir.removeEntry(ARGENTINA_PMTILES_FILENAME);
    } catch {
      // ignore if missing
    }
  }
  notifyVectorMapUpdated();
}

const styleTemplateCache: Partial<Record<'liberty' | 'dark', maplibregl.StyleSpecification>> = {};

async function loadStyleTemplate(name: 'liberty' | 'dark'): Promise<maplibregl.StyleSpecification> {
  const cached = styleTemplateCache[name];
  if (cached) {
    return JSON.parse(JSON.stringify(cached)) as maplibregl.StyleSpecification;
  }
  const res = await fetch(`/map-assets/styles/${name}-base.json`);
  if (!res.ok) {
    throw new Error('No se pudo cargar el estilo vectorial base.');
  }
  const json = (await res.json()) as maplibregl.StyleSpecification;
  styleTemplateCache[name] = json;
  return JSON.parse(JSON.stringify(json)) as maplibregl.StyleSpecification;
}

export function getPoiFilterClasses(category: PoiFilterCategory): string[] {
  switch (category) {
    case 'bicycle':
      return ['bicycle', 'bicycle_repair_station', 'bicycle_rental'];
    case 'fuel':
      return ['fuel', 'charging_station'];
    case 'food':
      return ['supermarket', 'convenience', 'grocery', 'bakery', 'restaurant', 'cafe', 'fast_food'];
    case 'water_health':
      return ['drinking_water', 'water', 'hospital', 'clinic', 'pharmacy', 'camp_site', 'lodging'];
    default:
      return [];
  }
}

export async function buildVectorMapStyle(options: {
  isDark: boolean;
  layerStyle: MapLayerStyle;
  useOfflinePMTiles: boolean;
  offlineOnly: boolean;
  poiFilter: PoiFilterCategory;
}): Promise<{ style: maplibregl.StyleSpecification; mode: 'offline-vector' | 'online-vector' | 'no-map-offline' }> {
  const baseName = options.isDark ? 'dark' : 'liberty';
  const style = await loadStyleTemplate(baseName);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  style.sprite = `${origin}/map-assets/sprites/ofm`;
  style.glyphs = `${origin}/map-assets/fonts/{fontstack}/{range}.pbf`;

  let mode: 'offline-vector' | 'online-vector' | 'no-map-offline' = 'online-vector';

  if (options.useOfflinePMTiles) {
    style.sources = {
      openmaptiles: {
        type: 'vector',
        url: `pmtiles://${ARGENTINA_PMTILES_KEY}`,
      },
    };
    mode = 'offline-vector';
  } else if (!options.offlineOnly && (typeof navigator === 'undefined' || navigator.onLine)) {
    style.sources = {
      openmaptiles: {
        type: 'vector',
        url: 'https://tiles.openfreemap.org/planet',
      },
    };
    mode = 'online-vector';
  } else {
    // Offline without local PMTiles: keep empty source + background layer so GPS track still renders cleanly
    style.sources = {};
    style.layers = (style.layers || []).filter((l: maplibregl.LayerSpecification) => l.type === 'background');
    mode = 'no-map-offline';
  }

  if (mode !== 'no-map-offline') {
    if (options.layerStyle === 'topo') {
      // Boost visibility of rural roads, tracks, cycling paths and water in Topo/Ruta mode
      for (const layer of style.layers) {
        if (layer.id === 'background' && layer.paint && 'background-color' in layer.paint) {
          (layer.paint as Record<string, unknown>)['background-color'] = options.isDark ? '#0B131B' : '#F3F4EC';
        }
        if (
          layer.type === 'line' &&
          'source-layer' in layer &&
          layer['source-layer'] === 'transportation' &&
          layer.id.includes('track')
        ) {
          layer.paint = {
            ...(layer.paint as Record<string, unknown>),
            'line-color': options.isDark ? '#F59E0B' : '#B45309',
            'line-width': 2.2,
          };
        }
      }
    }

    const classes = getPoiFilterClasses(options.poiFilter);
    if (classes.length > 0) {
      const poiMatchExpr: maplibregl.FilterSpecification = [
        'any',
        ['in', ['get', 'class'], ['literal', classes]],
        ['in', ['get', 'subclass'], ['literal', classes]],
      ];

      // Dim generic POIs and add prominent cycling POI highlight circles + labels
      for (const layer of style.layers) {
        if (
          'source-layer' in layer &&
          layer['source-layer'] === 'poi' &&
          layer.type === 'symbol'
        ) {
          layer.paint = {
            ...(layer.paint as Record<string, unknown>),
            'text-opacity': 0.25,
            'icon-opacity': 0.25,
          };
        }
      }

      style.layers.push(
        {
          id: 'maxbike-poi-highlight-circle',
          type: 'circle',
          source: 'openmaptiles',
          'source-layer': 'poi',
          minzoom: 11,
          filter: poiMatchExpr,
          paint: {
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 5, 16, 9],
            'circle-color': '#EA580C',
            'circle-stroke-color': '#FFFFFF',
            'circle-stroke-width': 2,
          },
        },
        {
          id: 'maxbike-poi-highlight-label',
          type: 'symbol',
          source: 'openmaptiles',
          'source-layer': 'poi',
          minzoom: 12,
          filter: poiMatchExpr,
          layout: {
            'text-field': ['coalesce', ['get', 'name'], ['get', 'subclass'], ['get', 'class']],
            'text-font': ['Noto Sans Bold'],
            'text-size': 12,
            'text-anchor': 'top',
            'text-offset': [0, 0.85],
            'text-max-width': 10,
          },
          paint: {
            'text-color': options.isDark ? '#FED7AA' : '#9A3412',
            'text-halo-color': options.isDark ? '#0F172A' : '#FFFFFF',
            'text-halo-width': 1.5,
          },
        }
      );
    }
  }

  return { style, mode };
}
