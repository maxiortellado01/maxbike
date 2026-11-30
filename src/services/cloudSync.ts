import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { normalizeOdometerLayout } from '../data/odometerLayouts';
import { VALID_ODOMETER_THEMES } from '../data/odometerThemes';
import type {
  CustomMapMarker,
  CustomMapMarkerCategory,
  GuidePoint,
  OdometerThemeId,
  PlannedRoute,
  Ride,
  RidePhoto,
  RideTerrainTag,
  RoutePlanMode,
  RouteTurnCue,
  SyncedUserSettings,
  ThemePreference,
  TrackPoint,
} from '../types/ride';
import { downsampleTrack } from './geoMath';
import {
  getAllRidesLocal,
  getPhotosForRideLocal,
  getRideLocal,
  saveCustomMarkerLocal,
  savePhotoLocal,
  savePlannedRouteLocal,
  saveRideLocal,
} from './offlineDb';
import { downsampleGuidePoints } from './routePlanner';
import { getNormalizedBikes, sanitizeBikeGarage, sanitizeRiderPrefs } from './riderPrefs';

const VALID_ODO_THEMES: OdometerThemeId[] = VALID_ODOMETER_THEMES;
const SETTINGS_DOC_ID = 'preferences';

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `id_${Date.now()}`;
}

export async function ensureUserProfile(
  user: User,
  themePreference: ThemePreference
): Promise<ThemePreference> {
  const uid = sanitizeId(user.uid);
  const userPath = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        displayName: (user.displayName || 'Ciclista MaxBike').slice(0, 120),
        email: (user.email || 'usuario@maxbike.app').slice(0, 160),
        photoURL: (user.photoURL || '').slice(0, 500),
        themePreference,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return themePreference;
    } else {
      const data = snap.data();
      const remotePref = data.themePreference as ThemePreference | undefined;
      return remotePref && ['auto', 'light', 'dark'].includes(remotePref) ? remotePref : themePreference;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function updateUserThemePreference(user: User, themePreference: ThemePreference): Promise<void> {
  const uid = sanitizeId(user.uid);
  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      themePreference,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

function buildSanitizedSettingsPayload(settings: SyncedUserSettings) {
  const safeTheme: OdometerThemeId = VALID_ODO_THEMES.includes(settings.odometerTheme)
    ? settings.odometerTheme
    : 'classic';
  const safeLayout = normalizeOdometerLayout(settings.odometerLayout);
  const safeRiderPrefs = sanitizeRiderPrefs(settings.riderPrefs);
  const safeGarage = sanitizeBikeGarage(settings.bikeGarage);

  return {
    clientUpdatedAtMs: Math.max(0, Math.round(settings.clientUpdatedAtMs || Date.now())),
    odometerTheme: safeTheme,
    batterySaverMode: Boolean(settings.batterySaverMode),
    odometerLayout: {
      presetId: safeLayout.presetId,
      heroMetrics: safeLayout.heroMetrics,
      secondaryMetrics: safeLayout.secondaryMetrics,
      baseTotalKm: safeLayout.baseTotalKm,
    },
    riderPrefs: {
      riderWeightKg: safeRiderPrefs.riderWeightKg,
      bikeWeightKg: safeRiderPrefs.bikeWeightKg,
      voiceEnabled: safeRiderPrefs.voiceEnabled,
      voiceIntervalKm: safeRiderPrefs.voiceIntervalKm,
      hydrationEnabled: safeRiderPrefs.hydrationEnabled,
      hydrationIntervalMin: safeRiderPrefs.hydrationIntervalMin,
      nutritionIntervalMin: safeRiderPrefs.nutritionIntervalMin,
      weeklyGoalKm: safeRiderPrefs.weeklyGoalKm,
      monthlyGoalKm: safeRiderPrefs.monthlyGoalKm,
      sosContactName: safeRiderPrefs.sosContactName,
      sosPhone: safeRiderPrefs.sosPhone,
      sosMessage: safeRiderPrefs.sosMessage,
      trackColorMode: safeRiderPrefs.trackColorMode,
      syncPhotosToFirebase: Boolean(safeRiderPrefs.syncPhotosToFirebase),
    },
    bikeGarage: {
      bikeName: safeGarage.bikeName,
      activeBikeId: safeGarage.activeBikeId || getNormalizedBikes(safeGarage)[0].id,
      components: safeGarage.components.map((c) => ({
        id: c.id,
        name: c.name,
        intervalKm: c.intervalKm,
        lastServiceKm: c.lastServiceKm,
        lastServiceAt: typeof c.lastServiceAt === 'number' && c.lastServiceAt > 0 ? Math.round(c.lastServiceAt) : 0,
      })),
      bikes: getNormalizedBikes(safeGarage).map((b) => ({
        id: b.id,
        name: b.name,
        type: b.type,
        weightKg: b.weightKg,
        baseKm: b.baseKm,
        components: b.components.map((c) => ({
          id: c.id,
          name: c.name,
          intervalKm: c.intervalKm,
          lastServiceKm: c.lastServiceKm,
          lastServiceAt: typeof c.lastServiceAt === 'number' && c.lastServiceAt > 0 ? Math.round(c.lastServiceAt) : 0,
        })),
      })),
    },
  };
}

function parseRemoteUserSettings(data: Record<string, unknown>): SyncedUserSettings {
  const rawTheme = data.odometerTheme as OdometerThemeId | undefined;
  return {
    clientUpdatedAtMs:
      typeof data.clientUpdatedAtMs === 'number' && Number.isFinite(data.clientUpdatedAtMs)
        ? Math.max(0, Math.round(data.clientUpdatedAtMs))
        : 0,
    odometerTheme: rawTheme && VALID_ODO_THEMES.includes(rawTheme) ? rawTheme : 'classic',
    batterySaverMode: Boolean(data.batterySaverMode),
    odometerLayout: normalizeOdometerLayout(data.odometerLayout),
    riderPrefs: sanitizeRiderPrefs(data.riderPrefs),
    bikeGarage: sanitizeBikeGarage(data.bikeGarage),
  };
}

export async function saveUserSettingsToCloud(
  user: User,
  settings: SyncedUserSettings
): Promise<SyncedUserSettings> {
  const uid = sanitizeId(user.uid);
  const settingsPath = `users/${uid}/settings/${SETTINGS_DOC_ID}`;
  const ref = doc(db, 'users', uid, 'settings', SETTINGS_DOC_ID);
  const payload = buildSanitizedSettingsPayload(settings);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await ensureUserProfile(user, 'auto');
      await setDoc(ref, {
        id: SETTINGS_DOC_ID,
        ownerId: uid,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
    return parseRemoteUserSettings(payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, settingsPath);
  }
}

export async function syncUserSettingsWithCloud(
  user: User,
  localSettings: SyncedUserSettings
): Promise<{ direction: 'pulled' | 'pushed' | 'unchanged'; settings: SyncedUserSettings }> {
  const uid = sanitizeId(user.uid);
  const settingsPath = `users/${uid}/settings/${SETTINGS_DOC_ID}`;
  const ref = doc(db, 'users', uid, 'settings', SETTINGS_DOC_ID);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const toPush: SyncedUserSettings = {
        ...localSettings,
        clientUpdatedAtMs: localSettings.clientUpdatedAtMs || Date.now(),
      };
      const pushed = await saveUserSettingsToCloud(user, toPush);
      return { direction: 'pushed', settings: pushed };
    }

    const remote = parseRemoteUserSettings(snap.data() as Record<string, unknown>);
    const localTs = localSettings.clientUpdatedAtMs || 0;

    if (remote.clientUpdatedAtMs > localTs) {
      return { direction: 'pulled', settings: remote };
    }

    if (localTs > remote.clientUpdatedAtMs) {
      const pushed = await saveUserSettingsToCloud(user, localSettings);
      return { direction: 'pushed', settings: pushed };
    }

    return { direction: 'unchanged', settings: remote };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, settingsPath);
  }
}

export async function syncRideToCloud(
  user: User,
  ride: Ride,
  photos: RidePhoto[],
  options?: { syncPhotos?: boolean }
): Promise<Ride> {
  const uid = sanitizeId(user.uid);
  const rideId = sanitizeId(ride.id);
  const ridePath = `users/${uid}/rides/${rideId}`;
  const shouldSyncPhotos = Boolean(options?.syncPhotos);

  await ensureUserProfile(user, 'auto');

  const sampledTrack = downsampleTrack(ride.trackPoints, 550).map((pt) => ({
    lat: pt.lat,
    lng: pt.lng,
    ele: Math.round(pt.ele),
    ts: pt.ts,
    spd: Number((pt.spd || 0).toFixed(1)),
  }));

  try {
    const rideRef = doc(db, 'users', uid, 'rides', rideId);
    const existingSnap = await getDoc(rideRef);

    if (!existingSnap.exists()) {
      const rideDoc: Record<string, unknown> = {
        id: rideId,
        ownerId: uid,
        title: (ride.title || 'Recorrido en bicicleta').slice(0, 160),
        region: (ride.region || 'Argentina').slice(0, 120),
        startedAt: ride.startedAt,
        endedAt: Math.max(ride.startedAt, ride.endedAt),
        distanceMeters: Math.max(0, Math.round(ride.distanceMeters)),
        elapsedSeconds: Math.max(0, Math.round(ride.elapsedSeconds)),
        movingSeconds: Math.max(0, Math.round(ride.movingSeconds)),
        avgSpeedKmh: Math.max(0, Number(ride.avgSpeedKmh.toFixed(1))),
        maxSpeedKmh: Math.max(0, Number(ride.maxSpeedKmh.toFixed(1))),
        elevationGainM: Math.max(0, Math.round(ride.elevationGainM)),
        elevationLossM: Math.max(0, Math.round(ride.elevationLossM)),
        minAltitudeM: Math.round(ride.minAltitudeM),
        maxAltitudeM: Math.round(ride.maxAltitudeM),
        photoCount: Math.min(100, photos.length),
        weatherSummary: (ride.weatherSummary || '').slice(0, 200),
        trackPoints: sampledTrack,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (ride.terrainTag && ['ruta', 'rural', 'mtb', 'urbano'].includes(ride.terrainTag)) {
        rideDoc.terrainTag = ride.terrainTag;
      }
      if (typeof ride.notes === 'string' && ride.notes.trim().length > 0) {
        rideDoc.notes = ride.notes.trim().slice(0, 500);
      }
      if (typeof ride.bikeId === 'string' && ride.bikeId.trim().length > 0) {
        rideDoc.bikeId = sanitizeId(ride.bikeId).slice(0, 64);
      }
      if (typeof ride.bikeName === 'string' && ride.bikeName.trim().length > 0) {
        rideDoc.bikeName = ride.bikeName.trim().slice(0, 50);
      }
      await setDoc(rideRef, rideDoc);
    } else {
      await updateDoc(rideRef, {
        photoCount: Math.min(100, photos.length),
        updatedAt: serverTimestamp(),
      });
    }

    if (shouldSyncPhotos) {
      for (const photo of photos.filter((p) => p.mediaType !== 'video').slice(0, 100)) {
        const photoId = sanitizeId(photo.id);
        const photoPath = `${ridePath}/photos/${photoId}`;
        const photoRef = doc(db, 'users', uid, 'rides', rideId, 'photos', photoId);
        const photoSnap = await getDoc(photoRef);
        if (!photoSnap.exists()) {
          const safeDataUrl = photo.dataUrl.slice(0, 319000);
          if (safeDataUrl.length >= 10) {
            try {
              await setDoc(photoRef, {
                id: photoId,
                ownerId: uid,
                rideId,
                lat: photo.lat,
                lng: photo.lng,
                altitudeM: Math.round(photo.altitudeM),
                caption: (photo.caption || '').slice(0, 240),
                dataUrl: safeDataUrl,
                capturedAt: photo.capturedAt,
                createdAt: serverTimestamp(),
              });
            } catch (err) {
              const errMsg = err instanceof Error ? err.message : String(err ?? '');
              if (/resource-exhausted|quota|limit/i.test(errMsg)) {
                console.warn('Cuota de Firestore alcanzada al subir fotos; se conserva el recorrido sin subir más fotos a Firebase.');
                break;
              }
              handleFirestoreError(err, OperationType.CREATE, photoPath);
            }
          }
        }
      }
    }

    const existingLocal = await getRideLocal(ride.id);
    const syncedRide: Ride = {
      ...ride,
      ownerId: uid,
      synced: true,
      driveFolderId: ride.driveFolderId ?? existingLocal?.driveFolderId,
      driveSyncedAt: ride.driveSyncedAt ?? existingLocal?.driveSyncedAt,
    };
    await saveRideLocal(syncedRide);
    return syncedRide;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, ridePath);
  }
}

export async function syncAllPendingRides(
  user: User,
  localRides: Ride[],
  options?: { syncPhotos?: boolean }
): Promise<number> {
  let syncedCount = 0;
  for (const ride of localRides) {
    if (!ride.synced) {
      const photos = await getPhotosForRideLocal(ride.id);
      await syncRideToCloud(user, ride, photos, options);
      syncedCount++;
    }
  }
  return syncedCount;
}

export async function pullCloudRidesToLocal(user: User): Promise<Ride[]> {
  const uid = sanitizeId(user.uid);
  const ridesPath = `users/${uid}/rides`;
  try {
    const q = query(
      collection(db, 'users', uid, 'rides'),
      where('ownerId', '==', uid)
    );
    const snap = await getDocs(q);
    const existingLocalRides = await getAllRidesLocal();
    const localDriveById = new Map(
      existingLocalRides.map((r) => [
        r.id,
        { driveFolderId: r.driveFolderId, driveSyncedAt: r.driveSyncedAt },
      ])
    );

    const pulled: Ride[] = [];
    for (const docSnap of snap.docs) {
      const d = docSnap.data();
      const rideId = String(d.id || docSnap.id);
      const localDrive = localDriveById.get(rideId);
      const ride: Ride = {
        id: rideId,
        ownerId: uid,
        title: String(d.title || 'Recorrido'),
        region: String(d.region || 'Argentina'),
        startedAt: Number(d.startedAt || 0),
        endedAt: Number(d.endedAt || 0),
        distanceMeters: Number(d.distanceMeters || 0),
        elapsedSeconds: Number(d.elapsedSeconds || 0),
        movingSeconds: Number(d.movingSeconds || 0),
        avgSpeedKmh: Number(d.avgSpeedKmh || 0),
        maxSpeedKmh: Number(d.maxSpeedKmh || 0),
        elevationGainM: Number(d.elevationGainM || 0),
        elevationLossM: Number(d.elevationLossM || 0),
        minAltitudeM: Number(d.minAltitudeM || 0),
        maxAltitudeM: Number(d.maxAltitudeM || 0),
        photoCount: Number(d.photoCount || 0),
        weatherSummary: String(d.weatherSummary || ''),
        terrainTag:
          typeof d.terrainTag === 'string' && ['ruta', 'rural', 'mtb', 'urbano'].includes(d.terrainTag)
            ? (d.terrainTag as RideTerrainTag)
            : undefined,
        notes: typeof d.notes === 'string' && d.notes.length > 0 ? d.notes.slice(0, 500) : undefined,
        bikeId: typeof d.bikeId === 'string' && d.bikeId.length > 0 ? d.bikeId.slice(0, 64) : undefined,
        bikeName: typeof d.bikeName === 'string' && d.bikeName.length > 0 ? d.bikeName.slice(0, 50) : undefined,
        trackPoints: Array.isArray(d.trackPoints) ? (d.trackPoints as TrackPoint[]) : [],
        synced: true,
        createdAtMs: Number(d.startedAt || Date.now()),
        driveFolderId: localDrive?.driveFolderId,
        driveSyncedAt: localDrive?.driveSyncedAt,
      };
      await saveRideLocal(ride);
      pulled.push(ride);

      // Also pull photos if any and not yet cached locally
      if (ride.photoCount > 0) {
        const localPhotos = await getPhotosForRideLocal(ride.id);
        if (localPhotos.length < ride.photoCount) {
          const photosPath = `${ridesPath}/${ride.id}/photos`;
          try {
            const pQuery = query(
              collection(db, 'users', uid, 'rides', ride.id, 'photos'),
              where('ownerId', '==', uid)
            );
            const pSnap = await getDocs(pQuery);
            for (const pDoc of pSnap.docs) {
              const pd = pDoc.data();
              await savePhotoLocal({
                id: String(pd.id || pDoc.id),
                ownerId: uid,
                rideId: ride.id,
                lat: Number(pd.lat || 0),
                lng: Number(pd.lng || 0),
                altitudeM: Number(pd.altitudeM || 0),
                caption: String(pd.caption || ''),
                dataUrl: String(pd.dataUrl || ''),
                capturedAt: Number(pd.capturedAt || Date.now()),
              });
            }
          } catch (pErr) {
            handleFirestoreError(pErr, OperationType.LIST, photosPath);
          }
        }
      }
    }
    pulled.sort((a, b) => b.startedAt - a.startedAt);
    return pulled;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, ridesPath);
  }
}

export async function updateRideMetadataInCloud(
  user: User,
  rideId: string,
  updates: {
    title: string;
    region: string;
    terrainTag?: RideTerrainTag;
    notes?: string;
    bikeId?: string;
    bikeName?: string;
  }
): Promise<void> {
  const uid = sanitizeId(user.uid);
  const cleanId = sanitizeId(rideId);
  const path = `users/${uid}/rides/${cleanId}`;
  const payload: Record<string, unknown> = {
    title: (updates.title.trim() || 'Recorrido').slice(0, 160),
    region: (updates.region.trim() || 'Argentina').slice(0, 120),
    notes: (updates.notes || '').trim().slice(0, 500),
    updatedAt: serverTimestamp(),
  };
  if (updates.terrainTag && ['ruta', 'rural', 'mtb', 'urbano'].includes(updates.terrainTag)) {
    payload.terrainTag = updates.terrainTag;
  }
  if (updates.bikeId && updates.bikeId.trim().length > 0) {
    payload.bikeId = sanitizeId(updates.bikeId).slice(0, 64);
  }
  if (typeof updates.bikeName === 'string' && updates.bikeName.trim().length > 0) {
    payload.bikeName = updates.bikeName.trim().slice(0, 50);
  }
  try {
    await updateDoc(doc(db, 'users', uid, 'rides', cleanId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteRideFromCloud(user: User, rideId: string): Promise<void> {
  const uid = sanitizeId(user.uid);
  const cleanId = sanitizeId(rideId);
  const path = `users/${uid}/rides/${cleanId}`;
  try {
    const pQuery = query(
      collection(db, 'users', uid, 'rides', cleanId, 'photos'),
      where('ownerId', '==', uid)
    );
    const pSnap = await getDocs(pQuery);
    for (const pDoc of pSnap.docs) {
      await deleteDoc(doc(db, 'users', uid, 'rides', cleanId, 'photos', pDoc.id));
    }
    await deleteDoc(doc(db, 'users', uid, 'rides', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncPlannedRouteToCloud(user: User, route: PlannedRoute): Promise<PlannedRoute> {
  const uid = sanitizeId(user.uid);
  const routeId = sanitizeId(route.id);
  const path = `users/${uid}/plannedRoutes/${routeId}`;

  await ensureUserProfile(user, 'auto');

  const safeWaypoints = route.waypoints.slice(0, 50).map((w) => ({
    lat: Number(w.lat.toFixed(6)),
    lng: Number(w.lng.toFixed(6)),
  }));
  const safePoints = downsampleGuidePoints(route.points, 560).map((p) => {
    const pt: { lat: number; lng: number; ele?: number } = {
      lat: Number(p.lat.toFixed(6)),
      lng: Number(p.lng.toFixed(6)),
    };
    if (typeof p.ele === 'number' && Number.isFinite(p.ele)) {
      pt.ele = Math.round(p.ele);
    }
    return pt;
  });
  const safeTurns = route.turns.slice(0, 80).map((t) => ({
    lat: Number(t.lat.toFixed(6)),
    lng: Number(t.lng.toFixed(6)),
    pointIndex: Math.max(0, Math.min(safePoints.length - 1, Math.round(t.pointIndex))),
    direction: String(t.direction || 'straight').slice(0, 32),
    instruction: String(t.instruction || 'Seguí por el camino').slice(0, 160),
  }));

  const safeElevationGainM =
    typeof route.elevationGainM === 'number' && Number.isFinite(route.elevationGainM) && route.elevationGainM >= 0
      ? Math.min(50_000, Math.round(route.elevationGainM))
      : 0;

  const payload = {
    name: (route.name.trim() || 'Ruta planificada').slice(0, 120),
    mode: route.mode === 'direct' ? ('direct' as RoutePlanMode) : ('bike' as RoutePlanMode),
    waypoints: safeWaypoints,
    points: safePoints,
    turns: safeTurns,
    totalDistanceMeters: Math.max(0, Math.round(route.totalDistanceMeters)),
    estimatedMinutes: Math.max(0, Math.round(route.estimatedMinutes)),
    elevationGainM: safeElevationGainM,
    updatedAtMs: Math.max(0, Math.round(route.updatedAtMs || Date.now())),
  };

  try {
    const ref = doc(db, 'users', uid, 'plannedRoutes', routeId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: routeId,
        ownerId: uid,
        ...payload,
        createdAtMs: Math.max(0, Math.round(route.createdAtMs || Date.now())),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }

    const syncedRoute: PlannedRoute = {
      ...route,
      id: routeId,
      ownerId: uid,
      synced: true,
    };
    await savePlannedRouteLocal(syncedRoute);
    return syncedRoute;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncAllPendingPlannedRoutes(
  user: User,
  localRoutes: PlannedRoute[]
): Promise<number> {
  let count = 0;
  for (const r of localRoutes) {
    if (!r.synced) {
      await syncPlannedRouteToCloud(user, r);
      count++;
    }
  }
  return count;
}

export async function pullCloudPlannedRoutesToLocal(user: User): Promise<PlannedRoute[]> {
  const uid = sanitizeId(user.uid);
  const path = `users/${uid}/plannedRoutes`;
  try {
    const q = query(
      collection(db, 'users', uid, 'plannedRoutes'),
      where('ownerId', '==', uid)
    );
    const snap = await getDocs(q);
    const pulled: PlannedRoute[] = [];
    for (const docSnap of snap.docs) {
      const d = docSnap.data();
      const waypoints: GuidePoint[] = Array.isArray(d.waypoints)
        ? (d.waypoints as GuidePoint[])
            .filter((p) => p && typeof p.lat === 'number' && typeof p.lng === 'number')
            .map((p) => ({ lat: p.lat, lng: p.lng }))
        : [];
      const points: GuidePoint[] = Array.isArray(d.points)
        ? (d.points as GuidePoint[])
            .filter((p) => p && typeof p.lat === 'number' && typeof p.lng === 'number')
            .map((p) => ({
              lat: p.lat,
              lng: p.lng,
              ele: typeof p.ele === 'number' && Number.isFinite(p.ele) ? Math.round(p.ele) : undefined,
            }))
        : [];
      if (waypoints.length < 2 || points.length < 2) continue;

      const turns: RouteTurnCue[] = Array.isArray(d.turns)
        ? (d.turns as RouteTurnCue[])
            .filter((t) => t && typeof t.lat === 'number' && typeof t.lng === 'number')
            .map((t) => ({
              lat: t.lat,
              lng: t.lng,
              pointIndex: Number(t.pointIndex || 0),
              direction: (t.direction || 'straight') as RouteTurnCue['direction'],
              instruction: String(t.instruction || 'Seguí por el camino'),
            }))
        : [];

      const route: PlannedRoute = {
        id: String(d.id || docSnap.id),
        ownerId: uid,
        name: String(d.name || 'Ruta planificada'),
        mode: d.mode === 'direct' ? 'direct' : 'bike',
        waypoints,
        points,
        turns,
        totalDistanceMeters: Number(d.totalDistanceMeters || 0),
        estimatedMinutes: Number(d.estimatedMinutes || 0),
        elevationGainM:
          typeof d.elevationGainM === 'number' && Number.isFinite(d.elevationGainM) && d.elevationGainM > 0
            ? Math.round(d.elevationGainM)
            : undefined,
        createdAtMs: Number(d.createdAtMs || Date.now()),
        updatedAtMs: Number(d.updatedAtMs || Date.now()),
        synced: true,
      };
      await savePlannedRouteLocal(route);
      pulled.push(route);
    }
    return pulled;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deletePlannedRouteFromCloud(user: User, routeId: string): Promise<void> {
  const uid = sanitizeId(user.uid);
  const cleanId = sanitizeId(routeId);
  const path = `users/${uid}/plannedRoutes/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'plannedRoutes', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

const VALID_MARKER_CATS = new Set<CustomMapMarkerCategory>(['water', 'shop', 'danger', 'viewpoint', 'rest']);

export async function syncCustomMarkerToCloud(
  user: User,
  marker: CustomMapMarker
): Promise<CustomMapMarker> {
  const uid = sanitizeId(user.uid);
  const markerId = sanitizeId(marker.id);
  const path = `users/${uid}/customMarkers/${markerId}`;

  await ensureUserProfile(user, 'auto');

  const safeCategory: CustomMapMarkerCategory = VALID_MARKER_CATS.has(marker.category)
    ? marker.category
    : 'rest';
  const payload = {
    name: (marker.name.trim() || 'Marcador').slice(0, 80),
    category: safeCategory,
    note: (marker.note || '').trim().slice(0, 240),
    lat: Math.max(-90, Math.min(90, Number(marker.lat.toFixed(6)))),
    lng: Math.max(-180, Math.min(180, Number(marker.lng.toFixed(6)))),
    updatedAtMs: Math.max(0, Math.round(marker.updatedAtMs || Date.now())),
  };

  try {
    const ref = doc(db, 'users', uid, 'customMarkers', markerId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: markerId,
        ownerId: uid,
        ...payload,
        createdAtMs: Math.max(0, Math.round(marker.createdAtMs || Date.now())),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }

    const syncedMarker: CustomMapMarker = {
      ...marker,
      id: markerId,
      ownerId: uid,
      category: safeCategory,
      name: payload.name,
      note: payload.note,
      lat: payload.lat,
      lng: payload.lng,
      synced: true,
    };
    await saveCustomMarkerLocal(syncedMarker);
    return syncedMarker;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncAllPendingCustomMarkers(
  user: User,
  localMarkers: CustomMapMarker[]
): Promise<number> {
  let count = 0;
  for (const m of localMarkers) {
    if (!m.synced) {
      await syncCustomMarkerToCloud(user, m);
      count++;
    }
  }
  return count;
}

export async function pullCloudCustomMarkersToLocal(user: User): Promise<CustomMapMarker[]> {
  const uid = sanitizeId(user.uid);
  const path = `users/${uid}/customMarkers`;
  try {
    const q = query(
      collection(db, 'users', uid, 'customMarkers'),
      where('ownerId', '==', uid)
    );
    const snap = await getDocs(q);
    const pulled: CustomMapMarker[] = [];
    for (const docSnap of snap.docs) {
      const d = docSnap.data();
      const cat = String(d.category || 'rest') as CustomMapMarkerCategory;
      const marker: CustomMapMarker = {
        id: String(d.id || docSnap.id),
        ownerId: uid,
        name: String(d.name || 'Marcador').slice(0, 80),
        category: VALID_MARKER_CATS.has(cat) ? cat : 'rest',
        note: String(d.note || '').slice(0, 240),
        lat: Number(d.lat || 0),
        lng: Number(d.lng || 0),
        createdAtMs: Number(d.createdAtMs || Date.now()),
        updatedAtMs: Number(d.updatedAtMs || Date.now()),
        synced: true,
      };
      await saveCustomMarkerLocal(marker);
      pulled.push(marker);
    }
    return pulled;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteCustomMarkerFromCloud(user: User, markerId: string): Promise<void> {
  const uid = sanitizeId(user.uid);
  const cleanId = sanitizeId(markerId);
  const path = `users/${uid}/customMarkers/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'customMarkers', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
