import type {
  CustomMapMarker,
  DownloadedRegionMeta,
  MapLayerStyle,
  PlannedRoute,
  Ride,
  RidePhoto,
  TrackPoint,
  WeatherSnapshot,
} from '../types/ride';

const DB_NAME = 'pedalsur_offline_db';
const DB_VERSION = 5;

export interface ActiveRideDraft {
  id: 'current';
  rideId: string;
  status: 'recording' | 'paused';
  startedAt: number;
  pausedAt: number | null;
  pausedAccumMs: number;
  movingAccumMs: number;
  lastMovingTickTs: number | null;
  trackPoints: TrackPoint[];
  photos: RidePhoto[];
  autoPauseEnabled: boolean;
  updatedAt: number;
}

export interface StoredTile {
  key: string; // `${layer}/${z}/${x}/${y}`
  layer: MapLayerStyle;
  regionId: string;
  blob: Blob;
  sizeBytes: number;
  storedAt: number;
}

export interface StoredVideoBlob {
  id: string; // matches RidePhoto.id
  rideId: string;
  blob: Blob;
  mimeType: string;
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
      if (!db.objectStoreNames.contains('videoBlobs')) {
        const videoStore = db.createObjectStore('videoBlobs', { keyPath: 'id' });
        videoStore.createIndex('rideId', 'rideId', { unique: false });
      }
      if (!db.objectStoreNames.contains('activeRideDraft')) {
        db.createObjectStore('activeRideDraft', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('plannedRoutes')) {
        db.createObjectStore('plannedRoutes', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('customMarkers')) {
        db.createObjectStore('customMarkers', { keyPath: 'id' });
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

export async function getRideLocal(rideId: string): Promise<Ride | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('rides', 'readonly');
    const req = tx.objectStore('rides').get(rideId);
    req.onsuccess = () => resolve((req.result as Ride | undefined) || null);
    req.onerror = () => reject(req.error);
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
    const tx = db.transaction(['rides', 'photos', 'videoBlobs'], 'readwrite');
    tx.objectStore('rides').delete(rideId);

    const photoCursor = tx.objectStore('photos').index('rideId').openCursor(IDBKeyRange.only(rideId));
    photoCursor.onsuccess = () => {
      const cursor = photoCursor.result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      }
    };

    const videoCursor = tx.objectStore('videoBlobs').index('rideId').openCursor(IDBKeyRange.only(rideId));
    videoCursor.onsuccess = () => {
      const cursor = videoCursor.result;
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

export async function saveVideoBlobLocal(id: string, rideId: string, blob: Blob): Promise<void> {
  const db = await openDb();
  const record: StoredVideoBlob = {
    id,
    rideId,
    blob,
    mimeType: blob.type || 'video/mp4',
    sizeBytes: blob.size,
    storedAt: Date.now(),
  };
  return new Promise((resolve, reject) => {
    const tx = db.transaction('videoBlobs', 'readwrite');
    tx.objectStore('videoBlobs').put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getVideoBlobLocal(id: string): Promise<Blob | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('videoBlobs', 'readonly');
    const req = tx.objectStore('videoBlobs').get(id);
    req.onsuccess = () => {
      const record = req.result as StoredVideoBlob | undefined;
      resolve(record ? record.blob : null);
    };
    req.onerror = () => reject(req.error);
  });
}

export interface PhotoPinMeta {
  id: string;
  rideId: string;
  lat: number;
  lng: number;
  altitudeM: number;
  caption: string;
  capturedAt: number;
  mediaType?: 'photo' | 'video';
}

export async function getAllPhotoPinsLocal(): Promise<PhotoPinMeta[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('photos', 'readonly');
    const store = tx.objectStore('photos');
    const pins: PhotoPinMeta[] = [];
    const cursorReq = store.openCursor();
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (cursor) {
        const p = cursor.value as RidePhoto;
        pins.push({
          id: p.id,
          rideId: p.rideId,
          lat: p.lat,
          lng: p.lng,
          altitudeM: p.altitudeM,
          caption: p.caption,
          capturedAt: p.capturedAt,
          mediaType: p.mediaType,
        });
        cursor.continue();
      } else {
        resolve(pins);
      }
    };
    cursorReq.onerror = () => reject(cursorReq.error);
  });
}

export async function getPhotoByIdLocal(photoId: string): Promise<RidePhoto | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('photos', 'readonly');
    const req = tx.objectStore('photos').get(photoId);
    req.onsuccess = () => resolve((req.result as RidePhoto | undefined) || null);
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

export async function saveActiveRideDraft(draft: ActiveRideDraft): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('activeRideDraft', 'readwrite');
    tx.objectStore('activeRideDraft').put(draft);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getActiveRideDraft(): Promise<ActiveRideDraft | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('activeRideDraft', 'readonly');
    const req = tx.objectStore('activeRideDraft').get('current');
    req.onsuccess = () => resolve((req.result as ActiveRideDraft | undefined) || null);
    req.onerror = () => reject(req.error);
  });
}

export async function clearActiveRideDraft(): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('activeRideDraft', 'readwrite');
    tx.objectStore('activeRideDraft').delete('current');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function savePlannedRouteLocal(route: PlannedRoute): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('plannedRoutes', 'readwrite');
    tx.objectStore('plannedRoutes').put(route);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAllPlannedRoutesLocal(): Promise<PlannedRoute[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('plannedRoutes', 'readonly');
    const req = tx.objectStore('plannedRoutes').getAll();
    req.onsuccess = () => {
      const items = (req.result as PlannedRoute[]) || [];
      items.sort((a, b) => (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0));
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deletePlannedRouteLocal(routeId: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('plannedRoutes', 'readwrite');
    tx.objectStore('plannedRoutes').delete(routeId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveCustomMarkerLocal(marker: CustomMapMarker): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('customMarkers', 'readwrite');
    tx.objectStore('customMarkers').put(marker);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAllCustomMarkersLocal(): Promise<CustomMapMarker[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('customMarkers', 'readonly');
    const req = tx.objectStore('customMarkers').getAll();
    req.onsuccess = () => {
      const items = (req.result as CustomMapMarker[]) || [];
      items.sort((a, b) => (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0));
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteCustomMarkerLocal(markerId: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('customMarkers', 'readwrite');
    tx.objectStore('customMarkers').delete(markerId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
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
