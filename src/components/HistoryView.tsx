import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  Cloud,
  CloudDownload,
  CloudOff,
  Download,
  FolderCheck,
  HardDriveUpload,
  MapPin,
  Play,
  Search,
  Trash2,
} from 'lucide-react';
import {
  backupRideToDrive,
  checkRideExistsInDrive,
  deleteDriveRideFolder,
  DriveAuthError,
  fetchDriveQuota,
  restoreRidesFromDrive,
  type DriveQuotaInfo,
} from '../services/driveBackup';
import { extractPhotoExif } from '../services/exifParser';
import {
  buildGPX,
  buildKML,
  formatBytes,
  formatDistanceKm,
  formatDuration,
  triggerFileDownload,
} from '../services/geoMath';
import { compressPhotoToDataUrl } from '../services/imageUtils';
import { getPhotosForRideLocal, savePhotoLocal, saveRideLocal, saveVideoBlobLocal } from '../services/offlineDb';
import { matchPhotoToAllRidesByTime, matchPhotoToSingleRide } from '../services/photoMatcher';
import { extractVideoMetadata, formatVideoDuration } from '../services/videoUtils';
import type { MapLayerStyle, Ride, RidePhoto, TrackPoint } from '../types/ride';
import { AltitudeChart } from './AltitudeChart';
import { DriveConfirmModal, type DriveConfirmState } from './DriveConfirmModal';
import { GoogleSignInButton } from './GoogleSignInButton';
import { VectorOfflineMap } from './VectorOfflineMap';

interface HistoryViewProps {
  rides: Ride[];
  isSignedIn: boolean;
  userId: string | null;
  driveToken: string | null;
  isSyncing: boolean;
  offlineOnlyMode: boolean;
  onSyncAll: () => void;
  onConnectDrive: () => Promise<void>;
  onRefreshLocalRides: () => Promise<Ride[]>;
  onNotify: (msg: string) => void;
  onDeleteRide: (rideId: string) => Promise<void>;
  onRidesPhotosSynced: (
    updatedRides: Ride[],
    rawFilesByPhotoId?: Map<string, File>,
    summaryMsg?: string
  ) => Promise<void>;
  isDark: boolean;
  layerStyle: MapLayerStyle;
  onSelectPhoto: (photo: RidePhoto) => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  rides,
  isSignedIn,
  userId,
  driveToken,
  isSyncing,
  offlineOnlyMode,
  onSyncAll,
  onConnectDrive,
  onRefreshLocalRides,
  onNotify,
  onDeleteRide,
  onRidesPhotosSynced,
  isDark,
  layerStyle,
  onSelectPhoto,
}) => {
  const [search, setSearch] = useState('');
  const [selectedRideId, setSelectedRideId] = useState<string | null>(rides[0]?.id ?? null);
  const [ridePhotos, setRidePhotos] = useState<RidePhoto[]>([]);
  const [hoverPoint, setHoverPoint] = useState<TrackPoint | null>(null);
  const [fitTrigger, setFitTrigger] = useState(0);
  const addPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const batchTimePhotoInputRef = useRef<HTMLInputElement | null>(null);

  const [driveQuota, setDriveQuota] = useState<DriveQuotaInfo | null>(null);
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveStatusText, setDriveStatusText] = useState<string | null>(null);
  const [timeSyncBusy, setTimeSyncBusy] = useState(false);
  const [timeSyncStatus, setTimeSyncStatus] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<DriveConfirmState | null>(null);
  const pendingConfirmActionRef = useRef<(() => Promise<void>) | null>(null);

  const filteredRides = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rides.filter(
      (r) => !q || r.title.toLowerCase().includes(q) || r.region.toLowerCase().includes(q)
    );
  }, [rides, search]);

  const selectedRide = useMemo(
    () => rides.find((r) => r.id === selectedRideId) || filteredRides[0] || null,
    [filteredRides, rides, selectedRideId]
  );

  useEffect(() => {
    if (!selectedRide) {
      setRidePhotos([]);
      return;
    }
    setFitTrigger((n) => n + 1);
    void getPhotosForRideLocal(selectedRide.id).then(setRidePhotos);
  }, [selectedRide?.id]);

  useEffect(() => {
    if (!driveToken || offlineOnlyMode) {
      setDriveQuota(null);
      return;
    }
    let cancelled = false;
    void fetchDriveQuota(driveToken)
      .then((q) => {
        if (!cancelled) setDriveQuota(q);
      })
      .catch(() => {
        if (!cancelled) setDriveQuota(null);
      });
    return () => {
      cancelled = true;
    };
  }, [driveToken, offlineOnlyMode]);

  const handleExportGPX = () => {
    if (!selectedRide) return;
    const xml = buildGPX(selectedRide, ridePhotos);
    const slug = selectedRide.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'ruta';
    triggerFileDownload(`${slug}.gpx`, xml, 'application/gpx+xml');
  };

  const handleExportKML = () => {
    if (!selectedRide) return;
    const xml = buildKML(selectedRide, ridePhotos);
    const slug = selectedRide.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'ruta';
    triggerFileDownload(`${slug}.kml`, xml, 'application/vnd.google-earth.kml+xml');
  };

  const handleAttachPhotosToSelectedRide = async (files: FileList) => {
    if (!selectedRide || files.length === 0 || timeSyncBusy) return;
    setTimeSyncBusy(true);
    const rawFilesByPhotoId = new Map<string, File>();
    const existingPhotos = await getPhotosForRideLocal(selectedRide.id);
    const newlyAdded: RidePhoto[] = [];
    let matchedByTimeCount = 0;
    let matchedByExifGpsCount = 0;

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const isVideo = file.type.startsWith('video/');
        setTimeSyncStatus(`Procesando ${isVideo ? 'video' : 'foto'} ${i + 1}/${files.length}...`);

        let capturedAt = file.lastModified || Date.now();
        let gpsLat: number | null = null;
        let gpsLng: number | null = null;
        let altitudeM: number | null = null;
        let dataUrl = '';
        let durationSec: number | undefined;

        if (isVideo) {
          const meta = await extractVideoMetadata(file);
          capturedAt = meta.capturedAt;
          durationSec = meta.durationSec;
          dataUrl = meta.posterDataUrl;
        } else {
          const exif = await extractPhotoExif(file);
          capturedAt = exif.capturedAt;
          gpsLat = exif.gpsLat;
          gpsLng = exif.gpsLng;
          altitudeM = exif.altitudeM;
        }

        const isDuplicate = existingPhotos.some(
          (p) => Math.abs(p.capturedAt - capturedAt) < 2000 && (p.mediaType || 'photo') === (isVideo ? 'video' : 'photo')
        );
        if (isDuplicate) continue;

        const match = matchPhotoToSingleRide(selectedRide, {
          capturedAt,
          timeSource: 'exif',
          gpsLat,
          gpsLng,
          altitudeM,
        });
        if (match.method === 'timestamp-track') matchedByTimeCount++;
        else if (match.method === 'exif-gps') matchedByExifGpsCount++;

        if (!isVideo) {
          dataUrl = await compressPhotoToDataUrl(file);
        }

        const photoId = `${isVideo ? 'video' : 'photo'}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const captionTime = new Date(match.capturedAt).toLocaleTimeString('es-AR', {
          hour: '2-digit',
          minute: '2-digit',
        });
        const photo: RidePhoto = {
          id: photoId,
          ownerId: userId || 'local',
          rideId: selectedRide.id,
          lat: match.lat,
          lng: match.lng,
          altitudeM: match.altitudeM,
          caption:
            match.method === 'timestamp-track'
              ? `${isVideo ? 'Video' : 'Foto'} cámara (${captionTime}) · ${selectedRide.region}`
              : `${isVideo ? 'Video' : 'Foto'} en ${selectedRide.region}`,
          dataUrl,
          capturedAt: match.capturedAt,
          mediaType: isVideo ? 'video' : 'photo',
          durationSec,
          mimeType: file.type || (isVideo ? 'video/mp4' : 'image/jpeg'),
        };

        await savePhotoLocal(photo);
        if (isVideo) {
          await saveVideoBlobLocal(photoId, selectedRide.id, file);
        }
        rawFilesByPhotoId.set(photoId, file);
        newlyAdded.push(photo);
        existingPhotos.push(photo);
      }

      if (newlyAdded.length === 0) {
        onNotify('Los archivos seleccionados ya estaban adjuntos en este recorrido.');
        return;
      }

      setRidePhotos([...existingPhotos].sort((a, b) => a.capturedAt - b.capturedAt));
      const detail =
        matchedByTimeCount > 0
          ? `${newlyAdded.length} recuerdo(s) ubicados por hora exacta (${matchedByTimeCount} en ruta).`
          : matchedByExifGpsCount > 0
            ? `${newlyAdded.length} recuerdo(s) ubicados por GPS de cámara.`
            : `${newlyAdded.length} archivo(s) agregados al recorrido.`;
      await onRidesPhotosSynced([selectedRide], rawFilesByPhotoId, detail);
    } finally {
      setTimeSyncBusy(false);
      setTimeSyncStatus(null);
    }
  };

  const handleBatchSyncGalleryPhotosByTime = async (files: FileList) => {
    if (files.length === 0 || rides.length === 0 || timeSyncBusy) return;
    setTimeSyncBusy(true);

    const rawFilesByPhotoId = new Map<string, File>();
    const photosCacheByRide = new Map<string, RidePhoto[]>();
    const affectedRidesMap = new Map<string, Ride>();

    let matchedCount = 0;
    let skippedDupes = 0;
    let unmatchedCount = 0;

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const isVideo = file.type.startsWith('video/');
        setTimeSyncStatus(`Leyendo fecha/hora ${isVideo ? 'video' : 'foto'} ${i + 1}/${files.length}...`);

        let capturedAt = file.lastModified || Date.now();
        let gpsLat: number | null = null;
        let gpsLng: number | null = null;
        let altitudeM: number | null = null;
        let dataUrl = '';
        let durationSec: number | undefined;

        if (isVideo) {
          const meta = await extractVideoMetadata(file);
          capturedAt = meta.capturedAt;
          durationSec = meta.durationSec;
          dataUrl = meta.posterDataUrl;
        } else {
          const exif = await extractPhotoExif(file);
          capturedAt = exif.capturedAt;
          gpsLat = exif.gpsLat;
          gpsLng = exif.gpsLng;
          altitudeM = exif.altitudeM;
        }

        const match = matchPhotoToAllRidesByTime(rides, {
          capturedAt,
          timeSource: 'exif',
          gpsLat,
          gpsLng,
          altitudeM,
        });

        if (!match) {
          unmatchedCount++;
          continue;
        }

        let rideExisting = photosCacheByRide.get(match.ride.id);
        if (!rideExisting) {
          rideExisting = await getPhotosForRideLocal(match.ride.id);
          photosCacheByRide.set(match.ride.id, rideExisting);
        }

        const isDuplicate = rideExisting.some(
          (p) => Math.abs(p.capturedAt - match.capturedAt) < 2000 && (p.mediaType || 'photo') === (isVideo ? 'video' : 'photo')
        );
        if (isDuplicate) {
          skippedDupes++;
          continue;
        }

        if (!isVideo) {
          dataUrl = await compressPhotoToDataUrl(file);
        }

        const photoId = `${isVideo ? 'video' : 'photo'}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const captionTime = new Date(match.capturedAt).toLocaleTimeString('es-AR', {
          hour: '2-digit',
          minute: '2-digit',
        });

        const photo: RidePhoto = {
          id: photoId,
          ownerId: userId || 'local',
          rideId: match.ride.id,
          lat: match.lat,
          lng: match.lng,
          altitudeM: match.altitudeM,
          caption: `${isVideo ? 'Video' : 'Cámara'} ${captionTime} · ${match.ride.region}`,
          dataUrl,
          capturedAt: match.capturedAt,
          mediaType: isVideo ? 'video' : 'photo',
          durationSec,
          mimeType: file.type || (isVideo ? 'video/mp4' : 'image/jpeg'),
        };

        await savePhotoLocal(photo);
        if (isVideo) {
          await saveVideoBlobLocal(photoId, match.ride.id, file);
        }
        rawFilesByPhotoId.set(photoId, file);
        rideExisting.push(photo);
        affectedRidesMap.set(match.ride.id, match.ride);
        matchedCount++;
      }

      const affectedRides = Array.from(affectedRidesMap.values());
      if (selectedRide && affectedRidesMap.has(selectedRide.id)) {
        const refreshed = await getPhotosForRideLocal(selectedRide.id);
        setRidePhotos(refreshed);
      }

      if (matchedCount === 0) {
        onNotify(
          skippedDupes > 0
            ? `No había archivos nuevos (${skippedDupes} ya estaban en el mapa, ${unmatchedCount} fuera de horario).`
            : 'Ninguno de los archivos coincide con la fecha y hora de tus recorridos guardados.'
        );
        return;
      }

      const summaryParts = [
        `${matchedCount} archivo(s) ubicados por hora en ${affectedRides.length} recorrido(s)`,
      ];
      if (skippedDupes > 0) summaryParts.push(`${skippedDupes} ya existían`);
      if (unmatchedCount > 0) summaryParts.push(`${unmatchedCount} fuera de horario`);

      await onRidesPhotosSynced(affectedRides, rawFilesByPhotoId, summaryParts.join(' · ') + '.');
    } finally {
      setTimeSyncBusy(false);
      setTimeSyncStatus(null);
    }
  };

  const refreshQuotaAfterDriveOp = async (token: string) => {
    try {
      const q = await fetchDriveQuota(token);
      setDriveQuota(q);
    } catch {
      // Ignore non-fatal quota refresh error
    }
  };

  const handleDriveError = (err: unknown) => {
    if (err instanceof DriveAuthError) {
      onNotify(err.message);
    } else {
      onNotify(err instanceof Error ? err.message : 'No se pudo completar la operación en Google Drive.');
    }
  };

  const executeBackupSelectedRide = async (ride: Ride, photos: RidePhoto[], overwriteExisting: boolean) => {
    if (!driveToken) return;
    setDriveBusy(true);
    try {
      const res = await backupRideToDrive(driveToken, ride, photos, {
        overwriteExisting,
        onProgress: (label) => setDriveStatusText(label),
      });
      await saveRideLocal({
        ...ride,
        driveFolderId: res.folderId,
        driveSyncedAt: Date.now(),
      });
      await onRefreshLocalRides();
      await refreshQuotaAfterDriveOp(driveToken);
      onNotify(
        `Google Drive: ${res.uploadedPhotos} fotos nuevas y ${res.updatedFiles} actualizadas en "MaxBike/${res.folderName}".`
      );
    } catch (err) {
      handleDriveError(err);
    } finally {
      setDriveBusy(false);
      setDriveStatusText(null);
    }
  };

  const handleBackupSelectedRideClick = async () => {
    if (!selectedRide || !driveToken || driveBusy) return;
    if (offlineOnlyMode) {
      onNotify('Desactivá "Modo Offline" para subir respaldos a Google Drive.');
      return;
    }
    setDriveBusy(true);
    setDriveStatusText('Verificando carpeta en Google Drive...');
    try {
      const check = await checkRideExistsInDrive(driveToken, selectedRide.id);
      if (check.exists) {
        setDriveBusy(false);
        setDriveStatusText(null);
        pendingConfirmActionRef.current = async () => {
          await executeBackupSelectedRide(selectedRide, ridePhotos, true);
        };
        setConfirmState({
          action: 'overwrite',
          title: '¿Actualizar respaldo en Google Drive?',
          description: `Ya existe la carpeta "${check.folderName}" en tu Google Drive con ${check.fileCount} archivo(s). Si continuás, se reemplazarán los archivos del recorrido y fotos con la versión actual.`,
          affectedSummary: `Carpeta: MaxBike/${check.folderName} · ${ridePhotos.length} foto(s) + GPX`,
          confirmLabel: 'Actualizar en Drive',
        });
        return;
      }
      await executeBackupSelectedRide(selectedRide, ridePhotos, false);
    } catch (err) {
      setDriveBusy(false);
      setDriveStatusText(null);
      handleDriveError(err);
    }
  };

  const handleDeleteSelectedFromDriveClick = async () => {
    if (!selectedRide || !driveToken || driveBusy) return;
    if (offlineOnlyMode) {
      onNotify('Desactivá "Modo Offline" para administrar archivos en Google Drive.');
      return;
    }
    setDriveBusy(true);
    setDriveStatusText('Buscando carpeta en Google Drive...');
    try {
      const check = await checkRideExistsInDrive(driveToken, selectedRide.id);
      setDriveBusy(false);
      setDriveStatusText(null);
      if (!check.folderId) {
        onNotify('Este recorrido todavía no tiene respaldo en Google Drive.');
        return;
      }
      pendingConfirmActionRef.current = async () => {
        setDriveBusy(true);
        setDriveStatusText('Eliminando respaldo en Google Drive...');
        try {
          await deleteDriveRideFolder(driveToken, check.folderId!);
          await saveRideLocal({
            ...selectedRide,
            driveFolderId: undefined,
            driveSyncedAt: undefined,
          });
          await onRefreshLocalRides();
          await refreshQuotaAfterDriveOp(driveToken);
          onNotify(`Carpeta "${check.folderName}" eliminada de Google Drive (tus datos locales siguen intactos).`);
        } catch (err) {
          handleDriveError(err);
        } finally {
          setDriveBusy(false);
          setDriveStatusText(null);
        }
      };
      setConfirmState({
        action: 'delete',
        title: '¿Eliminar respaldo de Google Drive?',
        description: `Se eliminará permanentemente de tu Google Drive la carpeta "${check.folderName}" con sus ${check.fileCount} archivo(s). Tu copia local en MaxBike no se borra.`,
        affectedSummary: `Carpeta a eliminar: MaxBike/${check.folderName}`,
        confirmLabel: 'Eliminar de Drive',
      });
    } catch (err) {
      setDriveBusy(false);
      setDriveStatusText(null);
      handleDriveError(err);
    }
  };

  const handleBackupAllMissingToDrive = async () => {
    if (!driveToken || driveBusy) return;
    if (offlineOnlyMode) {
      onNotify('Desactivá "Modo Offline" para subir respaldos a Google Drive.');
      return;
    }
    setDriveBusy(true);
    let totalNewPhotos = 0;
    let backedRides = 0;
    try {
      for (let i = 0; i < rides.length; i++) {
        const ride = rides[i];
        setDriveStatusText(`Respaldando recorrido ${i + 1}/${rides.length}: ${ride.title}...`);
        const photos = await getPhotosForRideLocal(ride.id);
        const res = await backupRideToDrive(driveToken, ride, photos, {
          overwriteExisting: false,
          onProgress: (label) => setDriveStatusText(`${ride.title}: ${label}`),
        });
        await saveRideLocal({
          ...ride,
          driveFolderId: res.folderId,
          driveSyncedAt: Date.now(),
        });
        totalNewPhotos += res.uploadedPhotos;
        backedRides++;
      }
      await onRefreshLocalRides();
      await refreshQuotaAfterDriveOp(driveToken);
      onNotify(`Google Drive al día: ${backedRides} recorridos revisados, ${totalNewPhotos} fotos nuevas guardadas.`);
    } catch (err) {
      handleDriveError(err);
    } finally {
      setDriveBusy(false);
      setDriveStatusText(null);
    }
  };

  const handleRestoreFromDrive = async () => {
    if (!driveToken || driveBusy) return;
    if (offlineOnlyMode) {
      onNotify('Desactivá "Modo Offline" para restaurar respaldos desde Google Drive.');
      return;
    }
    setDriveBusy(true);
    try {
      const { rides: driveRides, photos: drivePhotos } = await restoreRidesFromDrive(
        driveToken,
        userId || 'local',
        (msg) => setDriveStatusText(msg)
      );
      for (const r of driveRides) {
        await saveRideLocal(r);
      }
      for (const p of drivePhotos) {
        await savePhotoLocal(p);
      }
      await onRefreshLocalRides();
      if (selectedRide) {
        const refreshedPhotos = await getPhotosForRideLocal(selectedRide.id);
        setRidePhotos(refreshedPhotos);
      }
      onNotify(`Restaurado desde Google Drive: ${driveRides.length} recorridos y ${drivePhotos.length} fotos.`);
    } catch (err) {
      handleDriveError(err);
    } finally {
      setDriveBusy(false);
      setDriveStatusText(null);
    }
  };

  const pendingSyncCount = rides.filter((r) => !r.synced).length;
  const driveBackedCount = rides.filter((r) => !!r.driveFolderId).length;

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por ruta o provincia..."
            className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
          />
        </div>

        <input
          ref={batchTimePhotoInputRef}
          type="file"
          accept="image/*,video/*"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              void handleBatchSyncGalleryPhotosByTime(e.target.files);
            }
            e.target.value = '';
          }}
        />

        <div className="flex flex-wrap items-center gap-2.5">
          {rides.length > 0 && (
            <button
              type="button"
              onClick={() => batchTimePhotoInputRef.current?.click()}
              disabled={timeSyncBusy}
              title="Elegí fotos y videos grabados con tu celular y los ubicamos automáticamente en el mapa según fecha y hora"
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold inline-flex items-center gap-2 disabled:opacity-50 whitespace-nowrap"
            >
              <Clock className="w-4 h-4" />
              {timeSyncBusy && timeSyncStatus ? timeSyncStatus : 'Sincronizar fotos y videos por hora'}
            </button>
          )}
          {isSignedIn && pendingSyncCount > 0 && (
            <button
              type="button"
              onClick={onSyncAll}
              disabled={isSyncing}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-2"
            >
              <Cloud className="w-4 h-4" />
              Sincronizar ({pendingSyncCount})
            </button>
          )}
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {rides.length} recorridos guardados
          </span>
        </div>
      </div>

      {/* Google Drive 15 GB Backup Card */}
      <div className="rounded-2xl border border-emerald-500/30 bg-white dark:bg-slate-900 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Respaldo de fotos y rutas en Google Drive
            </h2>
            {driveQuota && (
              <span className="text-[11px] font-mono tabular-nums text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 px-2 py-0.5 rounded-lg">
                Usado {formatBytes(driveQuota.usageBytes)} de {formatBytes(driveQuota.limitBytes)}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {driveToken
              ? `Conectado a tu carpeta "MaxBike" en Google Drive (${driveBackedCount}/${rides.length} recorridos respaldados en calidad original + GPX).`
              : 'Guardá tus fotos en calidad original y tus recorridos en una carpeta "MaxBike" dentro de tus 15 GB gratis de Google Drive.'}
          </p>
          {driveStatusText && (
            <p className="text-xs font-mono text-sky-600 dark:text-sky-400">{driveStatusText}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!driveToken ? (
            <GoogleSignInButton
              label={isSignedIn ? 'Conectar Google Drive' : 'Iniciar sesión con Google'}
              onClick={() => void onConnectDrive()}
              disabled={offlineOnlyMode}
            />
          ) : (
            <>
              <button
                type="button"
                onClick={() => void handleBackupAllMissingToDrive()}
                disabled={driveBusy || rides.length === 0 || offlineOnlyMode}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
              >
                <HardDriveUpload className="w-4 h-4" />
                Respaldar fotos nuevas en Drive
              </button>
              <button
                type="button"
                onClick={() => void handleRestoreFromDrive()}
                disabled={driveBusy || offlineOnlyMode}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
              >
                <CloudDownload className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                Restaurar desde Drive
              </button>
            </>
          )}
        </div>
      </div>

      {rides.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Todavía no guardaste recorridos</h3>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Iniciá una salida desde el odómetro GPS para registrar tu distancia, perfil de altitud, fotos geolocalizadas por hora y exportar a GPX, KML o Google Drive.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Ride List */}
          <div className="lg:col-span-4 space-y-2.5 max-h-[680px] overflow-y-auto pr-1">
            {filteredRides.map((ride) => {
              const active = selectedRide?.id === ride.id;
              return (
                <button
                  key={ride.id}
                  type="button"
                  onClick={() => setSelectedRideId(ride.id)}
                  className={`w-full text-left rounded-2xl border p-4 transition-colors ${
                    active
                      ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/30'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">{ride.title}</h3>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {ride.driveFolderId && (
                        <span title="Respaldado en Google Drive">
                          <FolderCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        </span>
                      )}
                      {ride.synced ? (
                        <span title="Sincronizado en la nube">
                          <CheckCircle2 className="w-4 h-4 text-sky-500" />
                        </span>
                      ) : (
                        <span title="Guardado localmente">
                          <CloudOff className="w-4 h-4 text-slate-400" />
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>{ride.region}</span>
                    <span aria-hidden="true">·</span>
                    <span>{new Date(ride.startedAt).toLocaleDateString('es-AR')}</span>
                  </div>
                  <div className="mt-2.5 flex items-center gap-3 text-xs font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                    <span>{formatDistanceKm(ride.distanceMeters)} km</span>
                    <span aria-hidden="true">·</span>
                    <span>+{ride.elevationGainM} m</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDuration(ride.movingSeconds)}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Ride Detail + GPX/KML + Google Drive Actions */}
          {selectedRide && (
            <div className="lg:col-span-8 space-y-5">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold text-slate-900 dark:text-white">{selectedRide.title}</h2>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" />
                        {selectedRide.region}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{new Date(selectedRide.startedAt).toLocaleString('es-AR')}</span>
                      <span aria-hidden="true">·</span>
                      <span>{selectedRide.driveFolderId ? 'En Google Drive' : selectedRide.synced ? 'En la nube' : 'Solo local'}</span>
                    </div>
                  </div>

                  {/* Export GPX / KML / Drive & Delete */}
                  <div className="flex flex-wrap items-center gap-2">
                    {driveToken && (
                      <button
                        type="button"
                        onClick={() => void handleBackupSelectedRideClick()}
                        disabled={driveBusy || offlineOnlyMode}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40"
                      >
                        <HardDriveUpload className="w-3.5 h-3.5" />
                        {selectedRide.driveFolderId ? 'Actualizar Drive' : 'Guardar en Drive'}
                      </button>
                    )}
                    {driveToken && selectedRide.driveFolderId && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteSelectedFromDriveClick()}
                        disabled={driveBusy || offlineOnlyMode}
                        title="Eliminar carpeta de este recorrido en Google Drive"
                        className="min-h-[40px] px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Borrar de Drive
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleExportGPX}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Exportar GPX
                    </button>
                    <button
                      type="button"
                      onClick={handleExportKML}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Exportar KML
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteRide(selectedRide.id)}
                      aria-label="Eliminar recorrido local"
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:border-rose-300"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Summary Metrics */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 font-mono tabular-nums">
                  <div>
                    <p className="text-[11px] font-sans text-slate-500">Distancia total</p>
                    <p className="text-lg font-bold text-slate-900 dark:text-white">
                      {formatDistanceKm(selectedRide.distanceMeters)} km
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-sans text-slate-500">Tiempo mov. / Promedio</p>
                    <p className="text-lg font-bold text-slate-900 dark:text-white">
                      {formatDuration(selectedRide.movingSeconds)} · {selectedRide.avgSpeedKmh.toFixed(1)} km/h
                    </p>
                    {selectedRide.elapsedSeconds > selectedRide.movingSeconds + 5 && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Total con paradas: {formatDuration(selectedRide.elapsedSeconds)}
                      </p>
                    )}
                  </div>
                  <div>
                    <p className="text-[11px] font-sans text-slate-500">Desnivel + / -</p>
                    <p className="text-lg font-bold text-slate-900 dark:text-white">
                      +{selectedRide.elevationGainM} / -{selectedRide.elevationLossM} m
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-sans text-slate-500">Altitud mín / máx</p>
                    <p className="text-lg font-bold text-slate-900 dark:text-white">
                      {selectedRide.minAltitudeM} / {selectedRide.maxAltitudeM} m
                    </p>
                  </div>
                </div>
              </div>

              {/* Route Map */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2">
                <VectorOfflineMap
                  layerStyle={layerStyle}
                  offlineOnly={offlineOnlyMode}
                  isDark={isDark}
                  gpsLat={null}
                  gpsLng={null}
                  gpsAccuracyM={null}
                  trackPoints={selectedRide.trackPoints}
                  photos={ridePhotos}
                  highlightPoint={hoverPoint}
                  fitBoundsTrigger={fitTrigger}
                  onSelectPhoto={onSelectPhoto}
                  className="h-[320px] w-full"
                />
              </div>

              {/* Elevation Profile */}
              <AltitudeChart
                trackPoints={selectedRide.trackPoints}
                photos={ridePhotos}
                onHoverPoint={setHoverPoint}
                onSelectPhoto={onSelectPhoto}
              />

              {/* Geolocated Photos & Videos Gallery */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Fotos y videos geolocalizados ({ridePhotos.length})
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Podés elegir varias fotos o videos de tu celular; se ubican automáticamente por fecha y hora en el mapa y se suben a Google Drive.
                    </p>
                  </div>
                  <input
                    ref={addPhotoInputRef}
                    type="file"
                    accept="image/*,video/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        void handleAttachPhotosToSelectedRide(e.target.files);
                      }
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => addPhotoInputRef.current?.click()}
                    disabled={timeSyncBusy}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Camera className="w-3.5 h-3.5 text-orange-500" />
                    Agregar fotos o videos
                  </button>
                </div>

                {ridePhotos.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Este recorrido todavía no tiene fotos ni videos adjuntos.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {ridePhotos.map((p) => {
                      const isVideo = p.mediaType === 'video';
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => onSelectPhoto(p)}
                          className="group text-left rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800"
                        >
                          <div className="relative aspect-[4/3] overflow-hidden">
                            <img
                              src={p.dataUrl}
                              alt={p.caption || 'Recuerdo de ruta'}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                            />
                            {isVideo && (
                              <>
                                <span className="absolute inset-0 flex items-center justify-center bg-black/30">
                                  <span className="w-9 h-9 rounded-full bg-sky-600/90 flex items-center justify-center shadow-md">
                                    <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                                  </span>
                                </span>
                                <span className="absolute bottom-1.5 right-1.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-white">
                                  {formatVideoDuration(p.durationSec)}
                                </span>
                              </>
                            )}
                          </div>
                          <div className="p-2">
                            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {p.caption || (isVideo ? 'Video en ruta' : 'Punto fotográfico')}
                            </p>
                            <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              {p.altitudeM} m · {p.lat.toFixed(3)}, {p.lng.toFixed(3)}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Explicit Confirmation Modal for Drive Updates/Deletes */}
      <DriveConfirmModal
        state={confirmState}
        busy={driveBusy}
        onCancel={() => {
          pendingConfirmActionRef.current = null;
          setConfirmState(null);
        }}
        onConfirm={() => {
          const action = pendingConfirmActionRef.current;
          pendingConfirmActionRef.current = null;
          setConfirmState(null);
          if (action) void action();
        }}
      />
    </div>
  );
};
