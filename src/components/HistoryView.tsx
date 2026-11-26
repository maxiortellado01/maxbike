import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bike,
  Camera,
  CheckCircle2,
  Clock,
  Cloud,
  CloudDownload,
  CloudOff,
  Download,
  Edit3,
  FileText,
  Film,
  Flame,
  FolderCheck,
  HardDriveUpload,
  List,
  MapPin,
  Navigation,
  Play,
  Save,
  Search,
  Sparkles,
  Tag,
  Trash2,
  X,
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
  estimateCyclingCalories,
  formatBytes,
  formatDistanceKm,
  formatDuration,
  triggerFileDownload,
} from '../services/geoMath';
import { compressPhotoToDataUrl } from '../services/imageUtils';
import { getPhotosForRideLocal, savePhotoLocal, saveRideLocal, saveVideoBlobLocal } from '../services/offlineDb';
import { matchPhotoToAllRidesByTime, matchPhotoToSingleRide } from '../services/photoMatcher';
import { getNormalizedBikes, RIDE_TERRAIN_OPTIONS } from '../services/riderPrefs';
import { extractVideoMetadata, formatVideoDuration } from '../services/videoUtils';
import type {
  BikeGarageConfig,
  MapLayerStyle,
  Ride,
  RidePhoto,
  RiderPreferences,
  RideTerrainTag,
  TrackColorMode,
  TrackPoint,
} from '../types/ride';
import { AltitudeChart } from './AltitudeChart';
import { DriveConfirmModal, type DriveConfirmState } from './DriveConfirmModal';
import { GoogleSignInButton } from './GoogleSignInButton';
import { RideRecapVideoModal } from './RideRecapVideoModal';
import { RideShareCardModal } from './RideShareCardModal';
import { StatsRecordsPanel } from './StatsRecordsPanel';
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
  riderPrefs: RiderPreferences;
  bikeGarage: BikeGarageConfig;
  onUpdateRideDetails: (
    rideId: string,
    updates: {
      title: string;
      region: string;
      terrainTag?: RideTerrainTag;
      notes?: string;
      bikeId?: string;
      bikeName?: string;
    }
  ) => Promise<void>;
  onChangeTrackColorMode: (mode: TrackColorMode) => void;
  onUpdateGoals?: (weeklyGoalKm: number, monthlyGoalKm: number) => void;
  onFollowRideAsGuide: (ride: Ride) => void;
  onSelectPhoto: (photo: RidePhoto) => void;
  autoOpenRecapRideId?: string | null;
  onClearAutoOpenRecap?: () => void;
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
  riderPrefs,
  bikeGarage,
  onUpdateRideDetails,
  onChangeTrackColorMode,
  onUpdateGoals,
  onFollowRideAsGuide,
  onSelectPhoto,
  autoOpenRecapRideId,
  onClearAutoOpenRecap,
}) => {
  const [activeSubView, setActiveSubView] = useState<'rides' | 'stats'>('rides');
  const [search, setSearch] = useState('');
  const [terrainFilter, setTerrainFilter] = useState<'all' | RideTerrainTag>('all');
  const [bikeFilter, setBikeFilter] = useState<string>('all');
  const [selectedRideId, setSelectedRideId] = useState<string | null>(rides[0]?.id ?? null);
  const [ridePhotos, setRidePhotos] = useState<RidePhoto[]>([]);
  const [hoverPoint, setHoverPoint] = useState<TrackPoint | null>(null);
  const [fitTrigger, setFitTrigger] = useState(0);
  const [showRecapModal, setShowRecapModal] = useState(false);
  const [showShareCardModal, setShowShareCardModal] = useState(false);

  // Inline Ride Metadata Editor (#4 & #6)
  const [editingRide, setEditingRide] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editRegion, setEditRegion] = useState('');
  const [editTerrain, setEditTerrain] = useState<RideTerrainTag | ''>('');
  const [editNotes, setEditNotes] = useState('');
  const [editBikeId, setEditBikeId] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const addPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const batchTimePhotoInputRef = useRef<HTMLInputElement | null>(null);

  const [driveQuota, setDriveQuota] = useState<DriveQuotaInfo | null>(null);
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveStatusText, setDriveStatusText] = useState<string | null>(null);
  const [timeSyncBusy, setTimeSyncBusy] = useState(false);
  const [timeSyncStatus, setTimeSyncStatus] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<DriveConfirmState | null>(null);
  const pendingConfirmActionRef = useRef<(() => Promise<void>) | null>(null);

  const garageBikes = useMemo(() => getNormalizedBikes(bikeGarage), [bikeGarage]);
  const terrainLabelMap = useMemo(
    () =>
      Object.fromEntries(RIDE_TERRAIN_OPTIONS.map((o) => [o.id, o.label])) as Record<
        RideTerrainTag,
        string
      >,
    []
  );

  useEffect(() => {
    if (!autoOpenRecapRideId) return;
    const found = rides.find((r) => r.id === autoOpenRecapRideId);
    if (found) {
      setSelectedRideId(found.id);
      void getPhotosForRideLocal(found.id).then((loaded) => {
        setRidePhotos(loaded);
        setShowRecapModal(true);
        onClearAutoOpenRecap?.();
      });
    }
  }, [autoOpenRecapRideId, onClearAutoOpenRecap, rides]);

  const filteredRides = useMemo(() => {
    const q = search.trim().toLowerCase();
    const defaultBikeId = garageBikes[0]?.id;
    return rides.filter((r) => {
      if (terrainFilter !== 'all' && r.terrainTag !== terrainFilter) return false;
      if (bikeFilter !== 'all') {
        const effectiveBikeId = r.bikeId || defaultBikeId;
        if (effectiveBikeId !== bikeFilter) return false;
      }
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.region.toLowerCase().includes(q) ||
        (r.notes || '').toLowerCase().includes(q) ||
        (r.bikeName || '').toLowerCase().includes(q)
      );
    });
  }, [bikeFilter, garageBikes, rides, search, terrainFilter]);

  const selectedRide = useMemo(
    () => filteredRides.find((r) => r.id === selectedRideId) || filteredRides[0] || null,
    [filteredRides, selectedRideId]
  );

  useEffect(() => {
    setEditingRide(false);
    if (!selectedRide) {
      setRidePhotos([]);
      return;
    }
    setFitTrigger((n) => n + 1);
    void getPhotosForRideLocal(selectedRide.id).then(setRidePhotos);
  }, [selectedRide?.id]);

  const handleStartEditRide = () => {
    if (!selectedRide) return;
    setEditTitle(selectedRide.title);
    setEditRegion(selectedRide.region);
    setEditTerrain(selectedRide.terrainTag || '');
    setEditNotes(selectedRide.notes || '');
    setEditBikeId(selectedRide.bikeId || garageBikes[0]?.id || '');
    setEditingRide(true);
  };

  const handleSaveEditRide = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRide || savingEdit) return;
    setSavingEdit(true);
    try {
      const matchedBike = garageBikes.find((b) => b.id === editBikeId);
      await onUpdateRideDetails(selectedRide.id, {
        title: (editTitle.trim() || selectedRide.title).slice(0, 120),
        region: (editRegion.trim() || selectedRide.region).slice(0, 80),
        terrainTag: editTerrain || undefined,
        notes: editNotes.trim().slice(0, 500),
        bikeId: matchedBike?.id,
        bikeName: matchedBike?.name,
      });
      setEditingRide(false);
    } finally {
      setSavingEdit(false);
    }
  };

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

  const selectedRideCalories = selectedRide
    ? estimateCyclingCalories(
        selectedRide.distanceMeters,
        selectedRide.movingSeconds,
        selectedRide.elevationGainM,
        riderPrefs.riderWeightKg,
        riderPrefs.bikeWeightKg
      )
    : 0;

  return (
    <div className="space-y-5">
      {/* Sub-view Segmented Toggle: Recorridos | Estadísticas y Récords */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center rounded-2xl bg-slate-200/80 dark:bg-slate-800 p-1">
          <button
            type="button"
            onClick={() => setActiveSubView('rides')}
            className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
              activeSubView === 'rides'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <List className="w-4 h-4" />
            Recorridos ({rides.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveSubView('stats')}
            className={`min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
              activeSubView === 'stats'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <BarChart3 className="w-4 h-4 text-sky-500" />
            Estadísticas y Récords
          </button>
        </div>
      </div>

      {activeSubView === 'stats' ? (
        <StatsRecordsPanel
          rides={rides}
          riderWeightKg={riderPrefs.riderWeightKg}
          bikeWeightKg={riderPrefs.bikeWeightKg}
          weeklyGoalKm={riderPrefs.weeklyGoalKm}
          monthlyGoalKm={riderPrefs.monthlyGoalKm}
          onUpdateGoals={onUpdateGoals}
          onJumpToRide={(rideId) => {
            setSelectedRideId(rideId);
            setActiveSubView('rides');
          }}
        />
      ) : (
        <>
      {/* Top Bar + Terrain & Bike Filters (#4 & #6) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por ruta, provincia, bici o notas..."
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
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50 text-center leading-tight"
              >
                <Clock className="w-4 h-4 shrink-0" />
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
              {filteredRides.length}/{rides.length} recorridos
            </span>
          </div>
        </div>

        {/* Terrain & Bike Filter Row */}
        {rides.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 inline-flex items-center gap-1 mr-1">
                <Tag className="w-3.5 h-3.5" />
                Terreno:
              </span>
              <button
                type="button"
                onClick={() => setTerrainFilter('all')}
                className={`min-h-[30px] px-2.5 rounded-lg text-xs font-semibold transition-colors ${
                  terrainFilter === 'all'
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                Todas
              </button>
              {RIDE_TERRAIN_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTerrainFilter(opt.id)}
                  className={`min-h-[30px] px-2.5 rounded-lg text-xs font-semibold transition-colors ${
                    terrainFilter === opt.id
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {garageBikes.length > 1 && (
              <div className="flex items-center gap-1.5">
                <Bike className="w-3.5 h-3.5 text-slate-400" />
                <select
                  value={bikeFilter}
                  onChange={(e) => setBikeFilter(e.target.value)}
                  aria-label="Filtrar por bicicleta"
                  className="min-h-[32px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  <option value="all">Todas las bicis</option>
                  {garageBikes.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}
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
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-40 text-center leading-tight"
              >
                <HardDriveUpload className="w-4 h-4 shrink-0" />
                Respaldar fotos nuevas en Drive
              </button>
              <button
                type="button"
                onClick={() => void handleRestoreFromDrive()}
                disabled={driveBusy || offlineOnlyMode}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5 disabled:opacity-40 text-center leading-tight"
              >
                <CloudDownload className="w-4 h-4 shrink-0 text-sky-600 dark:text-sky-400" />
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
                  {(ride.terrainTag || ride.bikeName) && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                      {ride.terrainTag && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold">
                          {terrainLabelMap[ride.terrainTag] || ride.terrainTag}
                        </span>
                      )}
                      {ride.bikeName && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium truncate max-w-[160px]">
                          {ride.bikeName}
                        </span>
                      )}
                    </div>
                  )}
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
            {filteredRides.length === 0 && (
              <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No hay salidas que coincidan con los filtros elegidos.
              </div>
            )}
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
                    {(selectedRide.terrainTag || selectedRide.bikeName) && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                        {selectedRide.terrainTag && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold">
                            <Tag className="w-3 h-3" />
                            {terrainLabelMap[selectedRide.terrainTag] || selectedRide.terrainTag}
                          </span>
                        )}
                        {selectedRide.bikeName && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold">
                            <Bike className="w-3 h-3 text-sky-500" />
                            {selectedRide.bikeName}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Recap 3D Video / Share Card / Edit / Follow Guide / Export GPX / KML / Drive & Delete */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={editingRide ? () => setEditingRide(false) : handleStartEditRide}
                      className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
                        editingRide
                          ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      {editingRide ? 'Cerrar edición' : 'Editar detalles'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowRecapModal(true)}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs"
                    >
                      <Film className="w-3.5 h-3.5" />
                      Video 3D
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowShareCardModal(true)}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-orange-400 dark:text-orange-600" />
                      Tarjeta HD
                    </button>
                    {selectedRide.trackPoints.length >= 2 && (
                      <button
                        type="button"
                        onClick={() => onFollowRideAsGuide(selectedRide)}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl border border-violet-500/50 bg-violet-50 dark:bg-violet-950/30 text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-950/50 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        Seguir ruta
                      </button>
                    )}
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
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 font-mono tabular-nums">
                  <div>
                    <p className="text-[11px] font-sans text-slate-500">Distancia total</p>
                    <p className="text-lg font-bold text-slate-900 dark:text-white">
                      {formatDistanceKm(selectedRide.distanceMeters)} km
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-sans text-slate-500">Tiempo mov. / Prom.</p>
                    <p className="text-lg font-bold text-slate-900 dark:text-white">
                      {formatDuration(selectedRide.movingSeconds)} · {selectedRide.avgSpeedKmh.toFixed(1)}
                    </p>
                    {selectedRide.elapsedSeconds > selectedRide.movingSeconds + 5 && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Total: {formatDuration(selectedRide.elapsedSeconds)}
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
                  <div>
                    <p className="text-[11px] font-sans text-slate-500 inline-flex items-center gap-1">
                      <Flame className="w-3 h-3 text-amber-500" />
                      Calorías est.
                    </p>
                    <p className="text-lg font-bold text-amber-600 dark:text-amber-400">
                      {selectedRideCalories} kcal
                    </p>
                  </div>
                </div>

                {/* Inline Ride Metadata Editor (#4 & #6) */}
                {editingRide && (
                  <form
                    onSubmit={(e) => void handleSaveEditRide(e)}
                    className="rounded-xl border border-sky-500/40 bg-sky-50/40 dark:bg-sky-950/20 p-4 space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Título de la salida
                        </label>
                        <input
                          type="text"
                          maxLength={120}
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Región / Provincia
                        </label>
                        <input
                          type="text"
                          maxLength={80}
                          value={editRegion}
                          onChange={(e) => setEditRegion(e.target.value)}
                          className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Terreno
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          {RIDE_TERRAIN_OPTIONS.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setEditTerrain(editTerrain === opt.id ? '' : opt.id)}
                              className={`min-h-[32px] px-2.5 rounded-lg border text-xs font-semibold ${
                                editTerrain === opt.id
                                  ? 'border-emerald-500 bg-emerald-600 text-white'
                                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                          Bicicleta usada
                        </label>
                        <select
                          value={editBikeId}
                          onChange={(e) => setEditBikeId(e.target.value)}
                          className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                        >
                          {garageBikes.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        Notas de la salida (opcional, máx. 500 caracteres)
                      </label>
                      <textarea
                        rows={2}
                        maxLength={500}
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        placeholder="Ej. Mucho viento en contra al regreso, pinchadura en km 18, muy buenas sensaciones..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                      />
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingRide(false)}
                        className="min-h-[36px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" />
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        disabled={savingEdit}
                        className="min-h-[36px] px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40"
                      >
                        <Save className="w-3.5 h-3.5" />
                        {savingEdit ? 'Guardando...' : 'Guardar cambios'}
                      </button>
                    </div>
                  </form>
                )}

                {/* Ride Notes Display (#4) */}
                {!editingRide && selectedRide.notes && selectedRide.notes.trim().length > 0 && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 px-3.5 py-2.5 flex items-start gap-2">
                    <FileText className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                    <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                      {selectedRide.notes}
                    </p>
                  </div>
                )}
              </div>

              {/* Route Map with Speed / Grade Color Selector */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 space-y-2">
                <div className="px-2 pt-1 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Mapa del recorrido
                  </span>
                  <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5">
                    {(
                      [
                        { id: 'solid', label: 'Normal' },
                        { id: 'speed', label: 'Por velocidad' },
                        { id: 'grade', label: 'Por pendiente' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeTrackColorMode(opt.id)}
                        className={`min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          riderPrefs.trackColorMode === opt.id
                            ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <VectorOfflineMap
                  layerStyle={layerStyle}
                  offlineOnly={offlineOnlyMode}
                  isDark={isDark}
                  gpsLat={null}
                  gpsLng={null}
                  gpsAccuracyM={null}
                  trackPoints={selectedRide.trackPoints}
                  trackColorMode={riderPrefs.trackColorMode}
                  photos={ridePhotos}
                  highlightPoint={hoverPoint}
                  fitBoundsTrigger={fitTrigger}
                  onSelectPhoto={onSelectPhoto}
                  enableFullscreen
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

      {/* Relive-style 3D Route Recap Video Studio */}
      {showRecapModal && selectedRide && (
        <RideRecapVideoModal
          ride={selectedRide}
          photos={ridePhotos}
          offlineOnlyMode={offlineOnlyMode}
          driveToken={driveToken}
          riderWeightKg={riderPrefs.riderWeightKg}
          bikeWeightKg={riderPrefs.bikeWeightKg}
          initialTrackColorMode={riderPrefs.trackColorMode}
          onNotify={onNotify}
          onClose={() => setShowRecapModal(false)}
        />
      )}

      {/* HD PNG Social Share Card Modal */}
      {showShareCardModal && selectedRide && (
        <RideShareCardModal
          ride={selectedRide}
          photos={ridePhotos}
          riderWeightKg={riderPrefs.riderWeightKg}
          bikeWeightKg={riderPrefs.bikeWeightKg}
          onNotify={onNotify}
          onClose={() => setShowShareCardModal(false)}
        />
      )}
        </>
      )}
    </div>
  );
};
