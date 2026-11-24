import type { DownloadedRegionMeta, MapLayerStyle, Ride, RidePhoto, WeatherSnapshot } from '../types/ride';

const DB_NAME = 'pedalsur_offline_db';
const DB_VERSION = 1;

export interface StoredTile {
  key: string; // `${layer}/${z}/${x}/${y}`
  layer: MapLayerStyle;
  regionId: string;
  blob: Blob;
  sizeBytes: number;
  storedAt: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('mapTiles')) {
        const tileStore = db.createObjectStore('mapTiles', { keyPath: 'key' });
        tileStore.createIndex('regionId', 'regionId', { unique: false });
      }
      if (!db.objectStoreNames.contains('regionMeta')) {
        db.createObjectStore('regionMeta', { keyPath: 'regionId' });
      }
      if (!db.objectStoreNames.contains('rides')) {
        db.createObjectStore('rides', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('photos')) {
        const photoStore = db.createObjectStore('photos', { keyPath: 'id' });
        photoStore.createIndex('rideId', 'rideId', { unique: false });
      }
      if (!db.objectStoreNames.contains('weatherCache')) {
        db.createObjectStore('weatherCache', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

export async function putTile(tile: StoredTile): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('mapTiles', 'readwrite');
    tx.objectStore('mapTiles').put(tile);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getTileBlob(key: string): Promise<Blob | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('mapTiles', 'readonly');
    const req = tx.objectStore('mapTiles').get(key);
    req.onsuccess = () => {
      const record = req.result as StoredTile | undefined;
      resolve(record ? record.blob : null);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteTilesForRegion(regionId: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['mapTiles', 'regionMeta'], 'readwrite');
    const tileStore = tx.objectStore('mapTiles');
    const index = tileStore.index('regionId');
    const cursorReq = index.openCursor(IDBKeyRange.only(regionId));
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      }
    };
    tx.objectStore('regionMeta').delete(regionId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveRegionMeta(meta: DownloadedRegionMeta): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('regionMeta', 'readwrite');
    tx.objectStore('regionMeta').put(meta);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAllRegionMeta(): Promise<DownloadedRegionMeta[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('regionMeta', 'readonly');
    const req = tx.objectStore('regionMeta').getAll();
    req.onsuccess = () => resolve((req.result as DownloadedRegionMeta[]) || []);
    req.onerror = () => reject(req.error);
  });
}

export async function saveRideLocal(ride: Ride): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('rides', 'readwrite');
    tx.objectStore('rides').put(ride);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAllRidesLocal(): Promise<Ride[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('rides', 'readonly');
    const req = tx.objectStore('rides').getAll();
    req.onsuccess = () => {
      const items = (req.result as Ride[]) || [];
      items.sort((a, b) => b.startedAt - a.startedAt);
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteRideLocal(rideId: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['rides', 'photos'], 'readwrite');
    tx.objectStore('rides').delete(rideId);
    const photoStore = tx.objectStore('photos');
    const index = photoStore.index('rideId');
    const cursorReq = index.openCursor(IDBKeyRange.only(rideId));
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function savePhotoLocal(photo: RidePhoto): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('photos', 'readwrite');
    tx.objectStore('photos').put(photo);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getPhotosForRideLocal(rideId: string): Promise<RidePhoto[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('photos', 'readonly');
    const index = tx.objectStore('photos').index('rideId');
    const req = index.getAll(IDBKeyRange.only(rideId));
    req.onsuccess = () => {
      const items = (req.result as RidePhoto[]) || [];
      items.sort((a, b) => a.capturedAt - b.capturedAt);
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveWeatherCache(snapshot: WeatherSnapshot): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('weatherCache', 'readwrite');
    tx.objectStore('weatherCache').put({ id: 'latest', ...snapshot });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getWeatherCache(): Promise<WeatherSnapshot | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('weatherCache', 'readonly');
    const req = tx.objectStore('weatherCache').get('latest');
    req.onsuccess = () => {
      const res = req.result as (WeatherSnapshot & { id?: string }) | undefined;
      resolve(res ? { ...res, fromCache: true } : null);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function estimateStorageQuota(): Promise<{ usageBytes: number; quotaBytes: number }> {
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      return {
        usageBytes: est.usage || 0,
        quotaBytes: est.quota || 0,
      };
    } catch {
      return { usageBytes: 0, quotaBytes: 0 };
    }
  }
  return { usageBytes: 0, quotaBytes: 0 };
}
