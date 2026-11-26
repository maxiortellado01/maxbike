import { clearDriveAccessToken } from '../firebase';
import type { Ride, RidePhoto, RideTerrainTag, TrackPoint } from '../types/ride';
import { buildGPX } from './geoMath';
import { compressPhotoToDataUrl } from './imageUtils';
import { getVideoBlobLocal, savePhotoLocal } from './offlineDb';

const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';
const DRIVE_ABOUT_API = 'https://www.googleapis.com/drive/v3/about';
const MAXBIKE_ROOT_FOLDER_NAME = 'MaxBike';

export class DriveAuthError extends Error {
  constructor(message = 'Tu sesión de Google Drive venció o necesita autorización.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

export interface DriveQuotaInfo {
  limitBytes: number;
  usageBytes: number;
  usageInDriveBytes: number;
  userEmail: string;
}

export interface DriveRideFolderSummary {
  folderId: string;
  name: string;
  rideId: string;
  modifiedTime: string;
  fileCount: number;
  photoCount: number;
}

export interface DriveBackupResult {
  folderId: string;
  folderName: string;
  uploadedPhotos: number;
  skippedPhotos: number;
  updatedFiles: number;
  hadExistingFiles: boolean;
  uploadedFileIds: Record<string, string>;
}

interface DriveFileEntry {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  appProperties?: Record<string, string>;
}

function escapeDriveQuery(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function driveFetch(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers || {});
  headers.set('Authorization', `Bearer ${accessToken}`);
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401 || res.status === 403) {
    if (res.status === 401) {
      clearDriveAccessToken();
    }
    const text = await res.text().catch(() => '');
    throw new DriveAuthError(
      res.status === 401
        ? 'El permiso temporal de Google Drive expiró. Tocá "Conectar Google Drive" para renovarlo.'
        : `Google Drive rechazó la operación (${res.status}): ${text || 'sin permiso suficiente'}`
    );
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Error de Google Drive (${res.status}): ${text || res.statusText}`);
  }
  return res;
}

export async function fetchDriveQuota(accessToken: string): Promise<DriveQuotaInfo> {
  const res = await driveFetch(
    `${DRIVE_ABOUT_API}?fields=storageQuota,user(emailAddress)`,
    accessToken
  );
  const data = (await res.json()) as {
    storageQuota?: { limit?: string; usage?: string; usageInDrive?: string };
    user?: { emailAddress?: string };
  };
  return {
    limitBytes: Number(data.storageQuota?.limit || 15 * 1024 * 1024 * 1024),
    usageBytes: Number(data.storageQuota?.usage || 0),
    usageInDriveBytes: Number(data.storageQuota?.usageInDrive || 0),
    userEmail: data.user?.emailAddress || '',
  };
}

async function listDriveFiles(accessToken: string, query: string): Promise<DriveFileEntry[]> {
  const params = new URLSearchParams({
    q: query,
    fields: 'files(id,name,mimeType,modifiedTime,size,appProperties)',
    pageSize: '200',
    spaces: 'drive',
  });
  const res = await driveFetch(`${DRIVE_FILES_API}?${params.toString()}`, accessToken);
  const data = (await res.json()) as { files?: DriveFileEntry[] };
  return data.files || [];
}

async function createDriveFolder(
  accessToken: string,
  name: string,
  parentId?: string,
  appProperties?: Record<string, string>
): Promise<string> {
  const metadata: Record<string, unknown> = {
    name,
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentId) metadata.parents = [parentId];
  if (appProperties) metadata.appProperties = appProperties;

  const res = await driveFetch(`${DRIVE_FILES_API}?fields=id`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(metadata),
  });
  const created = (await res.json()) as { id: string };
  return created.id;
}

export async function ensureMaxBikeRootFolder(accessToken: string): Promise<string> {
  const q = [
    `name = '${escapeDriveQuery(MAXBIKE_ROOT_FOLDER_NAME)}'`,
    "mimeType = 'application/vnd.google-apps.folder'",
    "'root' in parents",
    'trashed = false',
  ].join(' and ');
  const found = await listDriveFiles(accessToken, q);
  if (found.length > 0) {
    return found[0].id;
  }
  return createDriveFolder(accessToken, MAXBIKE_ROOT_FOLDER_NAME, 'root', {
    maxbikeRoot: 'true',
  });
}

function buildRideFolderName(ride: Ride): string {
  const d = new Date(ride.startedAt);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const cleanTitle = (ride.title || 'Recorrido').replace(/[\\/:*?"<>|]/g, '-').slice(0, 60);
  return `${yyyy}-${mm}-${dd} - ${cleanTitle}`;
}

export async function findRideFolderInDrive(
  accessToken: string,
  rideId: string
): Promise<DriveFileEntry | null> {
  const rootId = await ensureMaxBikeRootFolder(accessToken);
  const q = [
    `'${escapeDriveQuery(rootId)}' in parents`,
    "mimeType = 'application/vnd.google-apps.folder'",
    `appProperties has { key='maxbikeRideId' and value='${escapeDriveQuery(rideId)}' }`,
    'trashed = false',
  ].join(' and ');
  const found = await listDriveFiles(accessToken, q);
  return found[0] || null;
}

async function uploadMultipartFile(
  accessToken: string,
  metadata: Record<string, unknown>,
  blob: Blob,
  existingFileId?: string
): Promise<string> {
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', blob);

  const url = existingFileId
    ? `${DRIVE_UPLOAD_API}/${encodeURIComponent(existingFileId)}?uploadType=multipart&fields=id`
    : `${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id`;

  const res = await driveFetch(url, accessToken, {
    method: existingFileId ? 'PATCH' : 'POST',
    body: form,
  });
  const json = (await res.json()) as { id: string };
  return json.id;
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

export async function checkRideExistsInDrive(
  accessToken: string,
  rideId: string
): Promise<{ exists: boolean; folderId: string | null; folderName: string | null; fileCount: number }> {
  const folder = await findRideFolderInDrive(accessToken, rideId);
  if (!folder) {
    return { exists: false, folderId: null, folderName: null, fileCount: 0 };
  }
  const files = await listDriveFiles(
    accessToken,
    `'${escapeDriveQuery(folder.id)}' in parents and trashed = false`
  );
  return {
    exists: files.length > 0,
    folderId: folder.id,
    folderName: folder.name,
    fileCount: files.length,
  };
}

export async function backupRideToDrive(
  accessToken: string,
  ride: Ride,
  photos: RidePhoto[],
  options: {
    overwriteExisting?: boolean;
    rawFilesByPhotoId?: Map<string, File>;
    onProgress?: (label: string, done: number, total: number) => void;
  } = {}
): Promise<DriveBackupResult> {
  const { overwriteExisting = false, rawFilesByPhotoId, onProgress } = options;
  const rootId = await ensureMaxBikeRootFolder(accessToken);
  const desiredName = buildRideFolderName(ride);

  let folder = await findRideFolderInDrive(accessToken, ride.id);
  let folderId = folder?.id;
  if (!folderId) {
    folderId = await createDriveFolder(accessToken, desiredName, rootId, {
      maxbikeRideId: ride.id,
      maxbikeKind: 'ride-folder',
    });
  }

  const existingFiles = await listDriveFiles(
    accessToken,
    `'${escapeDriveQuery(folderId)}' in parents and trashed = false`
  );
  const existingByPhotoId = new Map<string, DriveFileEntry>();
  let existingJsonFile: DriveFileEntry | undefined;
  let existingGpxFile: DriveFileEntry | undefined;

  for (const f of existingFiles) {
    const pid = f.appProperties?.maxbikePhotoId;
    if (pid) existingByPhotoId.set(pid, f);
    if (f.appProperties?.maxbikeKind === 'ride-meta' || f.name === 'recorrido.json') {
      existingJsonFile = f;
    }
    if (f.appProperties?.maxbikeKind === 'ride-gpx' || f.name.endsWith('.gpx')) {
      existingGpxFile = f;
    }
  }

  const totalSteps = photos.length + 2;
  let step = 0;
  let uploadedPhotos = 0;
  let skippedPhotos = 0;
  let updatedFiles = 0;
  const uploadedFileIds: Record<string, string> = {};

  // 1. Upload/update geolocated JPEG photos & Videos
  for (let i = 0; i < photos.length; i++) {
    const photo = photos[i];
    const isVideo = photo.mediaType === 'video';
    const existingPhotoFile = existingByPhotoId.get(photo.id);
    if (existingPhotoFile && !overwriteExisting) {
      uploadedFileIds[photo.id] = existingPhotoFile.id;
      if (isVideo && photo.driveFileId !== existingPhotoFile.id) {
        await savePhotoLocal({ ...photo, driveFileId: existingPhotoFile.id });
      }
      skippedPhotos++;
      step++;
      onProgress?.(
        `${isVideo ? 'Video' : 'Foto'} ${i + 1}/${photos.length} ya respaldado`,
        step,
        totalSteps
      );
      continue;
    }

    const safeSlug = (photo.caption || (isVideo ? 'video' : 'foto'))
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || (isVideo ? 'video' : 'foto');

    const rawOriginalFile = rawFilesByPhotoId?.get(photo.id);
    let blob: Blob | null = rawOriginalFile || null;
    if (isVideo && !blob) {
      blob = await getVideoBlobLocal(photo.id);
    }
    if (isVideo && !blob) {
      // Video blob no longer locally stored (already on Drive or missing); skip safely
      if (existingPhotoFile) uploadedFileIds[photo.id] = existingPhotoFile.id;
      skippedPhotos++;
      step++;
      continue;
    }
    if (!blob) {
      blob = await dataUrlToBlob(photo.dataUrl);
    }

    const ext = isVideo
      ? blob.type.includes('quicktime')
        ? 'mov'
        : blob.type.includes('webm')
          ? 'webm'
          : 'mp4'
      : 'jpg';
    const fileName = `${String(i + 1).padStart(2, '0')}_${safeSlug}.${ext}`;

    const metadata: Record<string, unknown> = {
      name: fileName,
      description: `${photo.caption || (isVideo ? 'Video en ruta' : 'Foto en ruta')} | GPS: ${photo.lat.toFixed(5)}, ${photo.lng.toFixed(5)} | Altitud: ${photo.altitudeM} m | ${new Date(photo.capturedAt).toLocaleString('es-AR')}`,
      appProperties: {
        maxbikeRideId: ride.id,
        maxbikePhotoId: photo.id,
        maxbikeKind: isVideo ? 'ride-video' : 'ride-photo',
        lat: String(photo.lat),
        lng: String(photo.lng),
        altitudeM: String(photo.altitudeM),
        capturedAt: String(photo.capturedAt),
        ...(isVideo && photo.durationSec ? { durationSec: String(photo.durationSec) } : {}),
      },
    };
    if (!existingPhotoFile) {
      metadata.parents = [folderId];
    }

    const driveId = await uploadMultipartFile(accessToken, metadata, blob, existingPhotoFile?.id);
    uploadedFileIds[photo.id] = driveId;
    if (isVideo && photo.driveFileId !== driveId) {
      await savePhotoLocal({ ...photo, driveFileId: driveId });
    }
    if (existingPhotoFile) updatedFiles++;
    else uploadedPhotos++;
    step++;
    onProgress?.(
      `Subiendo ${isVideo ? 'video' : 'foto'} ${i + 1}/${photos.length} a Google Drive...`,
      step,
      totalSteps
    );
  }

  // 2. Upload/update GPX route
  if (!existingGpxFile || overwriteExisting) {
    const gpxXml = buildGPX(ride, photos);
    const slug = ride.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'recorrido';
    const metadata: Record<string, unknown> = {
      name: `${slug}.gpx`,
      description: `Ruta GPS MaxBike (${ride.region})`,
      appProperties: {
        maxbikeRideId: ride.id,
        maxbikeKind: 'ride-gpx',
      },
    };
    if (!existingGpxFile) metadata.parents = [folderId];
    await uploadMultipartFile(
      accessToken,
      metadata,
      new Blob([gpxXml], { type: 'application/gpx+xml' }),
      existingGpxFile?.id
    );
    if (existingGpxFile) updatedFiles++;
  }
  step++;
  onProgress?.('Respaldando ruta GPX...', step, totalSteps);

  // 3. Upload/update full JSON ride metadata + photo/video index
  if (!existingJsonFile || overwriteExisting) {
    const rideSnapshot = {
      ...ride,
      photosMeta: photos.map((p) => ({
        id: p.id,
        lat: p.lat,
        lng: p.lng,
        altitudeM: p.altitudeM,
        caption: p.caption,
        capturedAt: p.capturedAt,
        mediaType: p.mediaType || 'photo',
        durationSec: p.durationSec,
        driveFileId: uploadedFileIds[p.id] || p.driveFileId,
        mimeType: p.mimeType,
        ...(p.mediaType === 'video' ? { posterDataUrl: p.dataUrl } : {}),
      })),
    };
    const metadata: Record<string, unknown> = {
      name: 'recorrido.json',
      description: 'Metadatos y traza completa de MaxBike para restaurar historial',
      appProperties: {
        maxbikeRideId: ride.id,
        maxbikeKind: 'ride-meta',
      },
    };
    if (!existingJsonFile) metadata.parents = [folderId];
    await uploadMultipartFile(
      accessToken,
      metadata,
      new Blob([JSON.stringify(rideSnapshot)], { type: 'application/json' }),
      existingJsonFile?.id
    );
    if (existingJsonFile) updatedFiles++;
  }
  step++;
  onProgress?.('Respaldo completado en Google Drive', step, totalSteps);

  return {
    folderId,
    folderName: folder?.name || desiredName,
    uploadedPhotos,
    skippedPhotos,
    updatedFiles,
    hadExistingFiles: existingFiles.length > 0,
    uploadedFileIds,
  };
}

export async function listDriveRideBackups(accessToken: string): Promise<DriveRideFolderSummary[]> {
  const rootId = await ensureMaxBikeRootFolder(accessToken);
  const folders = await listDriveFiles(
    accessToken,
    `'${escapeDriveQuery(rootId)}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );

  const summaries: DriveRideFolderSummary[] = [];
  for (const folder of folders) {
    const rideId = folder.appProperties?.maxbikeRideId;
    if (!rideId) continue;
    const files = await listDriveFiles(
      accessToken,
      `'${escapeDriveQuery(folder.id)}' in parents and trashed = false`
    );
    const photoCount = files.filter(
      (f) => f.appProperties?.maxbikeKind === 'ride-photo' || f.appProperties?.maxbikeKind === 'ride-video'
    ).length;
    summaries.push({
      folderId: folder.id,
      name: folder.name,
      rideId,
      modifiedTime: folder.modifiedTime || '',
      fileCount: files.length,
      photoCount,
    });
  }
  return summaries.sort((a, b) => b.name.localeCompare(a.name));
}

export async function restoreRidesFromDrive(
  accessToken: string,
  userId: string,
  onProgress?: (msg: string) => void
): Promise<{ rides: Ride[]; photos: RidePhoto[] }> {
  const summaries = await listDriveRideBackups(accessToken);
  const restoredRides: Ride[] = [];
  const restoredPhotos: RidePhoto[] = [];

  for (let i = 0; i < summaries.length; i++) {
    const folder = summaries[i];
    onProgress?.(`Leyendo respaldo ${i + 1}/${summaries.length}: ${folder.name}`);
    const files = await listDriveFiles(
      accessToken,
      `'${escapeDriveQuery(folder.folderId)}' in parents and trashed = false`
    );

    const metaFile = files.find(
      (f) => f.appProperties?.maxbikeKind === 'ride-meta' || f.name === 'recorrido.json'
    );
    if (!metaFile) continue;

    const metaRes = await driveFetch(`${DRIVE_FILES_API}/${metaFile.id}?alt=media`, accessToken);
    const rawMeta = (await metaRes.json()) as Partial<Ride> & {
      photosMeta?: Array<{
        id: string;
        lat: number;
        lng: number;
        altitudeM: number;
        caption: string;
        capturedAt: number;
        mediaType?: 'photo' | 'video';
        durationSec?: number;
        driveFileId?: string;
        mimeType?: string;
        posterDataUrl?: string;
      }>;
    };

    const rideId = rawMeta.id || folder.rideId;
    const ride: Ride = {
      id: rideId,
      ownerId: userId,
      title: rawMeta.title || folder.name,
      region: rawMeta.region || 'Argentina',
      startedAt: Number(rawMeta.startedAt || Date.now()),
      endedAt: Number(rawMeta.endedAt || Date.now()),
      distanceMeters: Number(rawMeta.distanceMeters || 0),
      elapsedSeconds: Number(rawMeta.elapsedSeconds || 0),
      movingSeconds: Number(rawMeta.movingSeconds || 0),
      avgSpeedKmh: Number(rawMeta.avgSpeedKmh || 0),
      maxSpeedKmh: Number(rawMeta.maxSpeedKmh || 0),
      elevationGainM: Number(rawMeta.elevationGainM || 0),
      elevationLossM: Number(rawMeta.elevationLossM || 0),
      minAltitudeM: Number(rawMeta.minAltitudeM || 0),
      maxAltitudeM: Number(rawMeta.maxAltitudeM || 0),
      photoCount: Number(rawMeta.photoCount || folder.photoCount || 0),
      weatherSummary: rawMeta.weatherSummary || '',
      terrainTag:
        typeof rawMeta.terrainTag === 'string' &&
        ['ruta', 'rural', 'mtb', 'urbano'].includes(rawMeta.terrainTag)
          ? (rawMeta.terrainTag as RideTerrainTag)
          : undefined,
      notes:
        typeof rawMeta.notes === 'string' && rawMeta.notes.trim().length > 0
          ? rawMeta.notes.trim().slice(0, 500)
          : undefined,
      bikeId:
        typeof rawMeta.bikeId === 'string' && rawMeta.bikeId.trim().length > 0
          ? rawMeta.bikeId.trim().slice(0, 64)
          : undefined,
      bikeName:
        typeof rawMeta.bikeName === 'string' && rawMeta.bikeName.trim().length > 0
          ? rawMeta.bikeName.trim().slice(0, 50)
          : undefined,
      trackPoints: Array.isArray(rawMeta.trackPoints) ? (rawMeta.trackPoints as TrackPoint[]) : [],
      synced: false,
      createdAtMs: Number(rawMeta.startedAt || Date.now()),
      driveFolderId: folder.folderId,
      driveSyncedAt: Date.now(),
    };

    const photoFiles = files.filter((f) => f.appProperties?.maxbikeKind === 'ride-photo');
    for (const pf of photoFiles) {
      const photoId = pf.appProperties?.maxbikePhotoId || pf.id;
      const metaMatch = rawMeta.photosMeta?.find((m) => m.id === photoId);
      const imgRes = await driveFetch(`${DRIVE_FILES_API}/${pf.id}?alt=media`, accessToken);
      const blob = await imgRes.blob();
      const file = new File([blob], pf.name, { type: blob.type || 'image/jpeg' });
      const dataUrl = await compressPhotoToDataUrl(file);

      restoredPhotos.push({
        id: photoId,
        ownerId: userId,
        rideId,
        lat: Number(metaMatch?.lat ?? pf.appProperties?.lat ?? -34.6037),
        lng: Number(metaMatch?.lng ?? pf.appProperties?.lng ?? -58.3816),
        altitudeM: Number(metaMatch?.altitudeM ?? pf.appProperties?.altitudeM ?? 0),
        caption: metaMatch?.caption || pf.name.replace(/\.jpg$/i, ''),
        dataUrl,
        capturedAt: Number(metaMatch?.capturedAt ?? pf.appProperties?.capturedAt ?? Date.now()),
        mediaType: 'photo',
        driveFileId: pf.id,
      });
    }

    const videoFiles = files.filter((f) => f.appProperties?.maxbikeKind === 'ride-video');
    for (const vf of videoFiles) {
      const photoId = vf.appProperties?.maxbikePhotoId || vf.id;
      const metaMatch = rawMeta.photosMeta?.find((m) => m.id === photoId);
      restoredPhotos.push({
        id: photoId,
        ownerId: userId,
        rideId,
        lat: Number(metaMatch?.lat ?? vf.appProperties?.lat ?? -34.6037),
        lng: Number(metaMatch?.lng ?? vf.appProperties?.lng ?? -58.3816),
        altitudeM: Number(metaMatch?.altitudeM ?? vf.appProperties?.altitudeM ?? 0),
        caption: metaMatch?.caption || vf.name.replace(/\.(mp4|mov|webm)$/i, ''),
        dataUrl: metaMatch?.posterDataUrl || 'data:image/jpeg;base64,',
        capturedAt: Number(metaMatch?.capturedAt ?? vf.appProperties?.capturedAt ?? Date.now()),
        mediaType: 'video',
        durationSec: metaMatch?.durationSec ?? Number(vf.appProperties?.durationSec || 0),
        driveFileId: vf.id,
        mimeType: metaMatch?.mimeType || vf.mimeType,
      });
    }

    restoredRides.push(ride);
  }

  return { rides: restoredRides, photos: restoredPhotos };
}

export async function fetchDriveFileBlob(accessToken: string, fileId: string): Promise<Blob> {
  const res = await driveFetch(`${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?alt=media`, accessToken);
  return res.blob();
}

export async function deleteDriveRideFolder(accessToken: string, folderId: string): Promise<void> {
  await driveFetch(`${DRIVE_FILES_API}/${encodeURIComponent(folderId)}`, accessToken, {
    method: 'DELETE',
  });
}

export async function uploadRecapVideoToDrive(
  accessToken: string,
  ride: Ride,
  videoBlob: Blob,
  fileName: string
): Promise<{ fileId: string; folderName: string }> {
  const rootId = await ensureMaxBikeRootFolder(accessToken);
  const desiredName = buildRideFolderName(ride);
  let folder = await findRideFolderInDrive(accessToken, ride.id);
  let folderId = folder?.id;
  if (!folderId) {
    folderId = await createDriveFolder(accessToken, desiredName, rootId, {
      maxbikeRideId: ride.id,
      maxbikeKind: 'ride-folder',
    });
  }

  const metadata: Record<string, unknown> = {
    name: fileName,
    parents: [folderId],
    description: `Video resumen 3D MaxBike (${ride.title} · ${ride.region})`,
    appProperties: {
      maxbikeRideId: ride.id,
      maxbikeKind: 'ride-recap-video',
    },
  };

  const fileId = await uploadMultipartFile(accessToken, metadata, videoBlob);
  return {
    fileId,
    folderName: folder?.name || desiredName,
  };
}

