import type { ArgentinaRegionDef, DownloadedRegionMeta, MapLayerStyle } from '../types/ride';
import { getTileBlob, putTile, saveRegionMeta } from './offlineDb';

export interface TileCoord {
  z: number;
  x: number;
  y: number;
}

export function lngToTileX(lng: number, zoom: number): number {
  return Math.floor(((lng + 180) / 360) * Math.pow(2, zoom));
}

export function latToTileY(lat: number, zoom: number): number {
  const rad = (lat * Math.PI) / 180;
  return Math.floor(
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * Math.pow(2, zoom)
  );
}

export function getTilesForBbox(
  bbox: [number, number, number, number],
  minZoom: number,
  maxZoom: number,
  maxTilesCap = 2400
): TileCoord[] {
  const [south, west, north, east] = bbox;
  const tiles: TileCoord[] = [];
  for (let z = minZoom; z <= maxZoom; z++) {
    const xMin = Math.max(0, lngToTileX(west, z));
    const xMax = Math.min(Math.pow(2, z) - 1, lngToTileX(east, z));
    const yMin = Math.max(0, latToTileY(north, z));
    const yMax = Math.min(Math.pow(2, z) - 1, latToTileY(south, z));
    for (let x = xMin; x <= xMax; x++) {
      for (let y = yMin; y <= yMax; y++) {
        tiles.push({ z, x, y });
        if (tiles.length >= maxTilesCap) return tiles;
      }
    }
  }
  return tiles;
}

export function countTilesForRegion(region: ArgentinaRegionDef): number {
  return getTilesForBbox(region.bbox, region.minZoom, region.maxZoom).length;
}

export function getTileUrl(layer: MapLayerStyle, z: number, x: number, y: number): string {
  if (layer === 'topo') {
    return `https://tile.opentopomap.org/${z}/${x}/${y}.png`;
  }
  return `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
}

export function makeTileKey(layer: MapLayerStyle, z: number, x: number, y: number): string {
  return `${layer}/${z}/${x}/${y}`;
}

export async function downloadRegionTiles(
  region: ArgentinaRegionDef,
  layer: MapLayerStyle,
  onProgress: (done: number, total: number, bytes: number) => void,
  signal: AbortSignal
): Promise<DownloadedRegionMeta> {
  const tiles = getTilesForBbox(region.bbox, region.minZoom, region.maxZoom);
  const total = tiles.length;
  let done = 0;
  let totalBytes = 0;
  let idx = 0;

  const workerCount = 4;

  const worker = async () => {
    while (idx < tiles.length) {
      if (signal.aborted) {
        throw new DOMException('Descarga cancelada', 'AbortError');
      }
      const current = tiles[idx++];
      const key = makeTileKey(layer, current.z, current.x, current.y);

      const existing = await getTileBlob(key);
      if (existing) {
        totalBytes += existing.size;
        done++;
        onProgress(done, total, totalBytes);
        continue;
      }

      const url = getTileUrl(layer, current.z, current.x, current.y);
      try {
        const res = await fetch(url, { signal, mode: 'cors' });
        if (res.ok) {
          const blob = await res.blob();
          await putTile({
            key,
            layer,
            regionId: region.id,
            blob,
            sizeBytes: blob.size,
            storedAt: Date.now(),
          });
          totalBytes += blob.size;
        }
      } catch (err) {
        if ((err as Error).name === 'AbortError') throw err;
        // Skip failed individual tile without aborting whole pack
      }
      done++;
      onProgress(done, total, totalBytes);
    }
  };

  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  const meta: DownloadedRegionMeta = {
    regionId: region.id,
    name: region.name,
    layer,
    tileCount: total,
    sizeBytes: totalBytes,
    downloadedAt: Date.now(),
  };
  await saveRegionMeta(meta);
  return meta;
}
