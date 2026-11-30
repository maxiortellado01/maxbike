import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { Moon, Sun, Sunrise, WifiOff, X } from 'lucide-react';
import { AppUpdateBanner } from './components/AppUpdateBanner';
import { Header } from './components/Header';
import { HistoryView } from './components/HistoryView';
import { MobileNav } from './components/MobileNav';
import { OdometerCockpit } from './components/OdometerCockpit';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OfflineMapView } from './components/OfflineMapView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SettingsView } from './components/SettingsView';
import { WeatherView } from './components/WeatherView';
import { DEFAULT_ODOMETER_LAYOUT, normalizeOdometerLayout } from './data/odometerLayouts';
import { VALID_ODOMETER_THEMES } from './data/odometerThemes';
import {
  formatAuthErrorEs,
  googleLogout,
  googleSignIn,
  initAuth,
  subscribeDriveToken,
} from './firebase';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useRideTracker } from './hooks/useRideTracker';
import { useThemeMode } from './hooks/useThemeMode';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import {
  checkForAppUpdate,
  getInstalledAppInfo,
  isNativeAppUpdaterSupported,
  type AppUpdateCheckResult,
  type InstalledAppInfo,
} from './services/appUpdater';
import {
  deleteCustomMarkerFromCloud,
  deletePlannedRouteFromCloud,
  deleteRideFromCloud,
  ensureUserProfile,
  pullCloudCustomMarkersToLocal,
  pullCloudPlannedRoutesToLocal,
  pullCloudRidesToLocal,
  saveUserSettingsToCloud,
  syncAllPendingCustomMarkers,
  syncAllPendingPlannedRoutes,
  syncAllPendingRides,
  syncCustomMarkerToCloud,
  syncPlannedRouteToCloud,
  syncRideToCloud,
  syncUserSettingsWithCloud,
  updateRideMetadataInCloud,
  updateUserThemePreference,
} from './services/cloudSync';
import { backupRideToDrive, fetchDriveFileBlob } from './services/driveBackup';
import {
  deleteCustomMarkerLocal,
  deletePlannedRouteLocal,
  deleteRideLocal,
  getAllCustomMarkersLocal,
  getAllPlannedRoutesLocal,
  getAllRidesLocal,
  getPhotosForRideLocal,
  getVideoBlobLocal,
  saveCustomMarkerLocal,
  savePlannedRouteLocal,
  saveRideLocal,
  saveVideoBlobLocal,
} from './services/offlineDb';
import { createGuideRouteFromRide, parseGpxToGuideRoute } from './services/gpxGuide';
import { buildReturnToStartGuide, plannedRouteToGuideRoute } from './services/routePlanner';
import {
  getAllBikesOverdueCount,
  getLocalSettingsOwnerUid,
  getLocalSettingsUpdatedAtMs,
  getNormalizedBikes,
  loadActiveGuideRoute,
  loadBikeGarage,
  loadRiderPrefs,
  saveActiveGuideRoute,
  saveBikeGarage,
  saveRiderPrefs,
  setLocalSettingsOwnerUid,
  setLocalSettingsUpdatedAtMs,
  syncGarageWithBikes,
} from './services/riderPrefs';
import { fetchRealtimeWeather } from './services/weatherService';
import {
  loadWallpaperConfig,
  resolveWallpaperImageUrl,
  saveWallpaperConfig,
  type WallpaperConfig,
} from './services/wallpaperStore';
import type {
  AppTab,
  BikeGarageConfig,
  CustomMapMarker,
  GuideRoute,
  MapLayerStyle,
  OdometerLayoutConfig,
  OdometerThemeId,
  PlannedRoute,
  Ride,
  RidePhoto,
  RiderPreferences,
  RideTerrainTag,
  SyncedUserSettings,
  ThemePreference,
  TrackColorMode,
  WeatherSnapshot,
} from './types/ride';

const ODO_THEME_STORAGE_KEY = 'maxbike_odo_theme';
const ODO_LAYOUT_STORAGE_KEY = 'maxbike_odo_layout';
const BATTERY_SAVER_STORAGE_KEY = 'maxbike_battery_saver';
const VALID_ODO_THEMES: OdometerThemeId[] = VALID_ODOMETER_THEMES;

function readInitialOdoTheme(): OdometerThemeId {
  try {
    const raw = localStorage.getItem(ODO_THEME_STORAGE_KEY) as OdometerThemeId | null;
    if (raw && VALID_ODO_THEMES.includes(raw)) return raw;
  } catch {
    // Ignore storage errors
  }
  return 'classic';
}

function readInitialOdoLayout(): OdometerLayoutConfig {
  try {
    const raw = localStorage.getItem(ODO_LAYOUT_STORAGE_KEY);
    if (raw) {
      return normalizeOdometerLayout(JSON.parse(raw));
    }
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_ODOMETER_LAYOUT;
}

function readInitialBatterySaver(): boolean {
  try {
    return localStorage.getItem(BATTERY_SAVER_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('odometer');
  const [user, setUser] = useState<User | null>(null);
  const [driveToken, setDriveToken] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [rides, setRides] = useState<Ride[]>([]);
  const [plannedRoutes, setPlannedRoutes] = useState<PlannedRoute[]>([]);
  const [customMarkers, setCustomMarkers] = useState<CustomMapMarker[]>([]);
  const [autoStartPlannerTrigger, setAutoStartPlannerTrigger] = useState(0);
  const [offlineOnlyMode, setOfflineOnlyMode] = useState(false);
  const [layerStyle, setLayerStyle] = useState<MapLayerStyle>('standard');
  const [odometerTheme, setOdometerTheme] = useState<OdometerThemeId>(readInitialOdoTheme);
  const [odometerLayout, setOdometerLayout] = useState<OdometerLayoutConfig>(readInitialOdoLayout);
  const [batterySaverMode, setBatterySaverMode] = useState<boolean>(readInitialBatterySaver);
  const [riderPrefs, setRiderPrefs] = useState<RiderPreferences>(loadRiderPrefs);
  const [bikeGarage, setBikeGarage] = useState<BikeGarageConfig>(() => loadBikeGarage(0));
  const [guideRoute, setGuideRoute] = useState<GuideRoute | null>(loadActiveGuideRoute);
  const [wallpaper, setWallpaper] = useState<WallpaperConfig>(loadWallpaperConfig);

  const [weather, setWeather] = useState<WeatherSnapshot | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [selectedPhoto, setSelectedPhoto] = useState<RidePhoto | null>(null);
  const [selectedVideoUrl, setSelectedVideoUrl] = useState<string | null>(null);
  const [loadingVideo, setLoadingVideo] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [autoOpenRecapRideId, setAutoOpenRecapRideId] = useState<string | null>(null);
  const [isOdometerFullscreen, setIsOdometerFullscreen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [installedAppInfo, setInstalledAppInfo] = useState<InstalledAppInfo | null>(null);
  const [availableUpdate, setAvailableUpdate] = useState<AppUpdateCheckResult | null>(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const settingsPushTimerRef = useRef<number | null>(null);
  const latestSettingsRef = useRef<SyncedUserSettings>({
    clientUpdatedAtMs: getLocalSettingsUpdatedAtMs(),
    odometerTheme,
    batterySaverMode,
    odometerLayout,
    riderPrefs,
    bikeGarage,
  });
  latestSettingsRef.current = {
    clientUpdatedAtMs: latestSettingsRef.current.clientUpdatedAtMs,
    odometerTheme,
    batterySaverMode,
    odometerLayout,
    riderPrefs,
    bikeGarage,
  };

  const isOnline = useOnlineStatus();
  const tracker = useRideTracker(user?.uid ?? null, batterySaverMode, {
    voiceEnabled: riderPrefs.voiceEnabled,
    voiceIntervalKm: riderPrefs.voiceIntervalKm,
    hydrationEnabled: riderPrefs.hydrationEnabled,
    hydrationIntervalMin: riderPrefs.hydrationIntervalMin,
    nutritionIntervalMin: riderPrefs.nutritionIntervalMin,
    guideRoute,
  });
  const { preference, setPreference, isDark, solarWindow } = useThemeMode(
    tracker.gps.lat,
    tracker.gps.lng
  );

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 4500);
  }, []);

  const handleChangeWallpaper = useCallback(
    (next: WallpaperConfig, notifyMsg?: string) => {
      const saved = saveWallpaperConfig(next);
      if (!saved && next.source === 'custom') {
        showToast('La imagen es demasiado pesada para guardarse localmente. Probá con otra foto.');
        return;
      }
      setWallpaper(next);
      if (notifyMsg) {
        showToast(notifyMsg);
      }
    },
    [showToast]
  );

  const activeWallpaperUrl = resolveWallpaperImageUrl(wallpaper);
  const showGlobalWallpaper = Boolean(activeWallpaperUrl && wallpaper.scope === 'all');

  const refreshLocalRides = useCallback(async () => {
    const items = await getAllRidesLocal();
    setRides(items);
    return items;
  }, []);

  const refreshLocalPlannedRoutes = useCallback(async () => {
    const items = await getAllPlannedRoutesLocal();
    setPlannedRoutes(items);
    return items;
  }, []);

  const refreshLocalCustomMarkers = useCallback(async () => {
    const items = await getAllCustomMarkersLocal();
    setCustomMarkers(items);
    return items;
  }, []);

  // Load local rides, planned routes & personal markers immediately on boot (works offline)
  useEffect(() => {
    void refreshLocalRides();
    void refreshLocalPlannedRoutes();
    void refreshLocalCustomMarkers();
  }, [refreshLocalCustomMarkers, refreshLocalPlannedRoutes, refreshLocalRides]);

  const handleCheckForUpdates = useCallback(
    async (silent: boolean) => {
      if (!isNativeAppUpdaterSupported()) {
        if (!silent) {
          showToast('Las actualizaciones automáticas de APK funcionan en la app instalada de Android.');
        }
        return;
      }
      if (offlineOnlyMode || !isOnline) {
        if (!silent) {
          showToast('Necesitás conexión a internet (y desactivar Modo Offline) para buscar actualizaciones.');
        }
        return;
      }
      setCheckingUpdate(true);
      try {
        const res = await checkForAppUpdate();
        setInstalledAppInfo({
          versionCode: res.currentVersionCode,
          versionName: res.currentVersionName,
          packageName: 'app.pedalsur.odometro',
          canRequestPackageInstalls: res.canRequestPackageInstalls,
        });
        if (res.updateAvailable) {
          setAvailableUpdate(res);
          setShowUpdateModal(true);
        } else if (!silent) {
          showToast(
            res.releaseReady
              ? `Ya tenés la última versión de MaxBike (v${res.currentVersionName}).`
              : 'Todavía no hay una versión publicada en GitHub Releases.'
          );
        }
      } catch (err) {
        if (!silent) {
          showToast(err instanceof Error ? err.message : 'No se pudo comprobar si hay actualizaciones.');
        }
      } finally {
        setCheckingUpdate(false);
      }
    },
    [isOnline, offlineOnlyMode, showToast]
  );

  // Read installed Android version on boot and silently check GitHub Releases once
  useEffect(() => {
    if (!isNativeAppUpdaterSupported()) return;
    void getInstalledAppInfo().then((info) => {
      if (info) setInstalledAppInfo(info);
    });
    if (offlineOnlyMode || !isOnline) return;
    const timer = window.setTimeout(() => {
      void handleCheckForUpdates(true);
    }, 2500);
    return () => window.clearTimeout(timer);
    // Run automatic check once on app startup when online
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load local or Google Drive video blob when a video marker/card is opened
  useEffect(() => {
    let revokedUrl: string | null = null;
    let cancelled = false;

    setSelectedVideoUrl(null);
    setVideoError(null);
    setLoadingVideo(false);

    if (!selectedPhoto || selectedPhoto.mediaType !== 'video') {
      return;
    }

    setLoadingVideo(true);
    void (async () => {
      try {
        const localBlob = await getVideoBlobLocal(selectedPhoto.id);
        if (cancelled) return;
        if (localBlob) {
          revokedUrl = URL.createObjectURL(localBlob);
          setSelectedVideoUrl(revokedUrl);
          return;
        }
        if (selectedPhoto.driveFileId && driveToken && !offlineOnlyMode) {
          const driveBlob = await fetchDriveFileBlob(driveToken, selectedPhoto.driveFileId);
          if (cancelled) return;
          await saveVideoBlobLocal(selectedPhoto.id, selectedPhoto.rideId, driveBlob);
          revokedUrl = URL.createObjectURL(driveBlob);
          setSelectedVideoUrl(revokedUrl);
          return;
        }
        if (selectedPhoto.driveFileId && !driveToken) {
          setVideoError('Conectá Google Drive para reproducir este video respaldado.');
        } else {
          setVideoError('Este video no se encontró en el almacenamiento local.');
        }
      } catch {
        if (!cancelled) {
          setVideoError('No se pudo cargar el video desde Google Drive.');
        }
      } finally {
        if (!cancelled) setLoadingVideo(false);
      }
    })();

    return () => {
      cancelled = true;
      if (revokedUrl) URL.revokeObjectURL(revokedUrl);
    };
  }, [driveToken, offlineOnlyMode, selectedPhoto]);

  // Auth listener & in-memory Drive token subscription
  useEffect(() => {
    const unsubToken = subscribeDriveToken(setDriveToken);
    const unsubAuth = initAuth((u, token) => {
      setUser(u);
      setDriveToken(token);
      setAuthReady(true);
    });
    return () => {
      unsubAuth();
      unsubToken();
    };
  }, []);

  const applyRemoteSettings = useCallback((remote: SyncedUserSettings) => {
    setOdometerTheme(remote.odometerTheme);
    setBatterySaverMode(remote.batterySaverMode);
    setOdometerLayout(remote.odometerLayout);
    setRiderPrefs(remote.riderPrefs);
    setBikeGarage(remote.bikeGarage);
    latestSettingsRef.current = remote;

    try {
      localStorage.setItem(ODO_THEME_STORAGE_KEY, remote.odometerTheme);
      localStorage.setItem(ODO_LAYOUT_STORAGE_KEY, JSON.stringify(remote.odometerLayout));
      localStorage.setItem(BATTERY_SAVER_STORAGE_KEY, String(remote.batterySaverMode));
    } catch {
      // Ignore storage quota errors
    }
    saveRiderPrefs(remote.riderPrefs);
    saveBikeGarage(remote.bikeGarage);
    setLocalSettingsUpdatedAtMs(remote.clientUpdatedAtMs);
  }, []);

  const scheduleCloudSettingsPush = useCallback(
    (nextSnapshot: SyncedUserSettings) => {
      latestSettingsRef.current = nextSnapshot;
      setLocalSettingsUpdatedAtMs(nextSnapshot.clientUpdatedAtMs);

      if (!user || !isOnline || offlineOnlyMode) return;
      if (settingsPushTimerRef.current) {
        window.clearTimeout(settingsPushTimerRef.current);
      }
      const targetUser = user;
      settingsPushTimerRef.current = window.setTimeout(() => {
        settingsPushTimerRef.current = null;
        void saveUserSettingsToCloud(targetUser, latestSettingsRef.current).catch(() => {
          // Local changes remain saved and will sync on next online session
        });
      }, 700);
    },
    [isOnline, offlineOnlyMode, user]
  );

  useEffect(() => {
    return () => {
      if (settingsPushTimerRef.current) {
        window.clearTimeout(settingsPushTimerRef.current);
      }
    };
  }, []);

  const handleCloudSync = useCallback(
    async (targetUser: User, silent = false) => {
      if (!navigator.onLine || offlineOnlyMode) return;
      setIsSyncing(true);
      try {
        const remotePref = await ensureUserProfile(targetUser, preference);
        if (remotePref !== preference) {
          setPreference(remotePref);
        }

        const storedOwnerUid = getLocalSettingsOwnerUid();
        const isDifferentAccount = Boolean(storedOwnerUid && storedOwnerUid !== targetUser.uid);
        const localForSync: SyncedUserSettings = isDifferentAccount
          ? { ...latestSettingsRef.current, clientUpdatedAtMs: 0 }
          : latestSettingsRef.current;

        const settingsSync = await syncUserSettingsWithCloud(targetUser, localForSync);
        setLocalSettingsOwnerUid(targetUser.uid);
        if (settingsSync.direction === 'pulled') {
          applyRemoteSettings(settingsSync.settings);
        } else if (settingsSync.direction === 'pushed') {
          latestSettingsRef.current = settingsSync.settings;
          setLocalSettingsUpdatedAtMs(settingsSync.settings.clientUpdatedAtMs);
        }

        const currentLocal = await getAllRidesLocal();
        const syncPhotos = Boolean(latestSettingsRef.current.riderPrefs.syncPhotosToFirebase);
        const uploaded = await syncAllPendingRides(targetUser, currentLocal, { syncPhotos });
        await pullCloudRidesToLocal(targetUser);
        await refreshLocalRides();

        const localPlans = await getAllPlannedRoutesLocal();
        await syncAllPendingPlannedRoutes(targetUser, localPlans);
        await pullCloudPlannedRoutesToLocal(targetUser);
        await refreshLocalPlannedRoutes();

        const localMarkers = await getAllCustomMarkersLocal();
        await syncAllPendingCustomMarkers(targetUser, localMarkers);
        await pullCloudCustomMarkersToLocal(targetUser);
        await refreshLocalCustomMarkers();

        if (!silent) {
          showToast(
            uploaded > 0
              ? `Sincronizado: ${uploaded} recorridos, rutas, marcadores, ajustes y garaje.`
              : 'Historial, rutas, marcadores, ajustes, garaje y SOS sincronizados.'
          );
        }
      } catch (err) {
        if (!silent) {
          showToast(err instanceof Error ? err.message : 'Error al sincronizar con la nube.');
        }
      } finally {
        setIsSyncing(false);
      }
    },
    [
      applyRemoteSettings,
      offlineOnlyMode,
      preference,
      refreshLocalCustomMarkers,
      refreshLocalPlannedRoutes,
      refreshLocalRides,
      setPreference,
      showToast,
    ]
  );

  useEffect(() => {
    if (authReady && user && isOnline && !offlineOnlyMode) {
      void handleCloudSync(user, true);
    }
  }, [authReady, isOnline, offlineOnlyMode, user]);

  useEffect(() => {
    if (!driveToken || !isOnline || offlineOnlyMode) return;
    let cancelled = false;
    void (async () => {
      try {
        const localRides = await getAllRidesLocal();
        const pendingDrive = localRides.filter((r) => !r.driveFolderId);
        if (pendingDrive.length === 0) return;
        for (const ride of pendingDrive) {
          if (cancelled) break;
          const photos = await getPhotosForRideLocal(ride.id);
          const res = await backupRideToDrive(driveToken, ride, photos, { overwriteExisting: false });
          await saveRideLocal({ ...ride, driveFolderId: res.folderId, driveSyncedAt: Date.now() });
        }
        if (!cancelled) {
          await refreshLocalRides();
        }
      } catch {
        // Non-fatal; user can also trigger manual Drive backup in Historial
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [driveToken, isOnline, offlineOnlyMode, refreshLocalRides]);

  // Weather polling at current GPS or default Buenos Aires coords
  const refreshWeather = useCallback(async () => {
    const lat = tracker.gps.lat ?? -34.6037;
    const lng = tracker.gps.lng ?? -58.3816;
    setWeatherLoading(true);
    try {
      const snap = await fetchRealtimeWeather(lat, lng, offlineOnlyMode);
      if (snap) setWeather(snap);
    } finally {
      setWeatherLoading(false);
    }
  }, [offlineOnlyMode, tracker.gps.lat, tracker.gps.lng]);

  useEffect(() => {
    void refreshWeather();
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void refreshWeather();
      }
    }, 10 * 60_000);
    return () => clearInterval(timer);
  }, [tracker.gps.hasLock, offlineOnlyMode]);

  const handleSignIn = async () => {
    try {
      const { accessToken } = await googleSignIn();
      setDriveToken(accessToken);
      showToast(
        accessToken
          ? 'Sesión iniciada y Google Drive conectado (15 GB disponibles para tus fotos).'
          : 'Sesión iniciada con Google.'
      );
    } catch (err) {
      showToast(formatAuthErrorEs(err));
    }
  };

  const handleSignOut = async () => {
    await googleLogout();
    setDriveToken(null);
    showToast('Sesión cerrada. Tus datos siguen disponibles localmente.');
  };

  const handleChangeTheme = async (next: ThemePreference) => {
    setPreference(next);
    if (user && isOnline && !offlineOnlyMode) {
      try {
        await updateUserThemePreference(user, next);
      } catch {
        // Local preference already saved
      }
    }
  };

  const handleChangeOdometerTheme = (next: OdometerThemeId) => {
    setOdometerTheme(next);
    try {
      localStorage.setItem(ODO_THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage quota errors
    }
    scheduleCloudSettingsPush({
      ...latestSettingsRef.current,
      odometerTheme: next,
      clientUpdatedAtMs: Date.now(),
    });
  };

  const handleChangeOdometerLayout = (next: OdometerLayoutConfig) => {
    const normalized = normalizeOdometerLayout(next);
    setOdometerLayout(normalized);
    try {
      localStorage.setItem(ODO_LAYOUT_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // Ignore storage quota errors
    }
    scheduleCloudSettingsPush({
      ...latestSettingsRef.current,
      odometerLayout: normalized,
      clientUpdatedAtMs: Date.now(),
    });
  };

  const handleToggleBatterySaver = (enabled: boolean) => {
    setBatterySaverMode(enabled);
    try {
      localStorage.setItem(BATTERY_SAVER_STORAGE_KEY, String(enabled));
    } catch {
      // Ignore storage quota errors
    }
    scheduleCloudSettingsPush({
      ...latestSettingsRef.current,
      batterySaverMode: enabled,
      clientUpdatedAtMs: Date.now(),
    });
  };

  const handleChangeRiderPrefs = (next: RiderPreferences) => {
    setRiderPrefs(next);
    saveRiderPrefs(next);
    scheduleCloudSettingsPush({
      ...latestSettingsRef.current,
      riderPrefs: next,
      clientUpdatedAtMs: Date.now(),
    });
  };

  const handleChangeTrackColorMode = (mode: TrackColorMode) => {
    handleChangeRiderPrefs({ ...riderPrefs, trackColorMode: mode });
  };

  const handleUpdateGoals = (weeklyGoalKm: number, monthlyGoalKm: number) => {
    handleChangeRiderPrefs({ ...riderPrefs, weeklyGoalKm, monthlyGoalKm });
    showToast('Metas de kilómetros actualizadas y sincronizadas.');
  };

  const handleChangeBikeGarage = (next: BikeGarageConfig) => {
    setBikeGarage(next);
    saveBikeGarage(next);
    scheduleCloudSettingsPush({
      ...latestSettingsRef.current,
      bikeGarage: next,
      clientUpdatedAtMs: Date.now(),
    });
  };

  const handleSelectActiveBike = (bikeId: string) => {
    const bikes = getNormalizedBikes(bikeGarage);
    const nextGarage = syncGarageWithBikes(bikes, bikeId);
    handleChangeBikeGarage(nextGarage);
    showToast(`Bici activa: ${nextGarage.bikeName}`);
  };

  const handleSaveCustomMarker = async (draft: Omit<CustomMapMarker, 'ownerId' | 'synced'>) => {
    const localMarker: CustomMapMarker = {
      ...draft,
      ownerId: user?.uid || 'local',
      synced: false,
    };
    await saveCustomMarkerLocal(localMarker);
    await refreshLocalCustomMarkers();

    if (user && isOnline && !offlineOnlyMode) {
      try {
        await syncCustomMarkerToCloud(user, localMarker);
        await refreshLocalCustomMarkers();
        showToast(`Marcador "${localMarker.name}" guardado y respaldado en Google.`);
        return;
      } catch {
        // Remains saved locally
      }
    }
    showToast(`Marcador "${localMarker.name}" guardado en tu mapa.`);
  };

  const handleDeleteCustomMarker = async (markerId: string) => {
    await deleteCustomMarkerLocal(markerId);
    await refreshLocalCustomMarkers();
    if (user && isOnline && !offlineOnlyMode) {
      try {
        await deleteCustomMarkerFromCloud(user, markerId);
      } catch {
        // Ignore if local-only
      }
    }
    showToast('Marcador eliminado del mapa.');
  };

  const handleUpdateRideDetails = async (
    rideId: string,
    updates: {
      title: string;
      region: string;
      terrainTag?: RideTerrainTag;
      notes?: string;
      bikeId?: string;
      bikeName?: string;
    }
  ) => {
    const target = rides.find((r) => r.id === rideId);
    if (!target) return;
    const updated: Ride = {
      ...target,
      title: updates.title,
      region: updates.region,
      terrainTag: updates.terrainTag,
      notes: updates.notes,
      bikeId: updates.bikeId,
      bikeName: updates.bikeName,
      synced: false,
    };
    await saveRideLocal(updated);
    await refreshLocalRides();

    if (user && isOnline && !offlineOnlyMode) {
      try {
        await updateRideMetadataInCloud(user, rideId, updates);
        await saveRideLocal({ ...updated, synced: true });
        await refreshLocalRides();
        showToast('Detalles del recorrido actualizados y sincronizados.');
        return;
      } catch {
        // Local update saved; full sync will retry
      }
    }
    showToast('Detalles del recorrido actualizados.');
  };

  const handleImportGpxGuideFile = async (file: File) => {
    try {
      const xml = await file.text();
      const parsed = parseGpxToGuideRoute(xml, file.name);
      setGuideRoute(parsed);
      saveActiveGuideRoute(parsed);
      showToast(`Ruta guía cargada: ${parsed.name} (${(parsed.totalDistanceMeters / 1000).toFixed(1)} km)`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo cargar el archivo GPX.');
    }
  };

  const handleFollowRideAsGuide = (ride: Ride) => {
    const route = createGuideRouteFromRide(ride);
    setGuideRoute(route);
    saveActiveGuideRoute(route);
    setActiveTab('odometer');
    showToast(`Modo guía activo: siguiendo "${ride.title}"`);
  };

  const handleClearGuideRoute = () => {
    setGuideRoute(null);
    saveActiveGuideRoute(null);
    showToast('Ruta guía quitada del mapa.');
  };

  const handleOpenRoutePlanner = () => {
    setAutoStartPlannerTrigger((t) => t + 1);
    setActiveTab('map');
  };

  const handleSavePlannedRoute = async (
    draft: Omit<PlannedRoute, 'ownerId' | 'synced'>,
    followNow: boolean
  ) => {
    const localPlan: PlannedRoute = {
      ...draft,
      ownerId: user?.uid || 'local',
      synced: false,
    };
    await savePlannedRouteLocal(localPlan);
    await refreshLocalPlannedRoutes();

    let syncedCloud = false;
    if (user && isOnline && !offlineOnlyMode) {
      try {
        await syncPlannedRouteToCloud(user, localPlan);
        await refreshLocalPlannedRoutes();
        syncedCloud = true;
      } catch {
        // Saved locally; will sync automatically on next online session
      }
    }

    if (followNow) {
      const guide = plannedRouteToGuideRoute(localPlan);
      setGuideRoute(guide);
      saveActiveGuideRoute(guide);
      setActiveTab('odometer');
      showToast(
        syncedCloud
          ? `Ruta "${localPlan.name}" guardada en Google y lista para seguir con GPS.`
          : `Ruta "${localPlan.name}" guardada y lista para seguir con GPS.`
      );
    } else {
      showToast(
        syncedCloud
          ? `Ruta "${localPlan.name}" guardada y respaldada en tu cuenta de Google.`
          : `Ruta "${localPlan.name}" guardada en tu dispositivo.`
      );
    }
  };

  const handleDeletePlannedRoute = async (routeId: string) => {
    await deletePlannedRouteLocal(routeId);
    await refreshLocalPlannedRoutes();
    if (guideRoute?.id === `guide_plan_${routeId}`) {
      setGuideRoute(null);
      saveActiveGuideRoute(null);
    }
    if (user && isOnline && !offlineOnlyMode) {
      try {
        await deletePlannedRouteFromCloud(user, routeId);
      } catch {
        // Ignore if route was local-only
      }
    }
    showToast('Ruta planificada eliminada.');
  };

  const handleFollowPlannedRoute = (route: PlannedRoute) => {
    const guide = plannedRouteToGuideRoute(route);
    setGuideRoute(guide);
    saveActiveGuideRoute(guide);
    setActiveTab('odometer');
    showToast(`Guía GPS activa: siguiendo "${route.name}"`);
  };

  const handleReturnToStart = async () => {
    if (tracker.gps.lat === null || tracker.gps.lng === null) {
      showToast('Esperando señal GPS para calcular el regreso al inicio.');
      return;
    }
    try {
      const { guide, usedTrackRetrace } = await buildReturnToStartGuide(
        tracker.gps.lat,
        tracker.gps.lng,
        tracker.trackPoints,
        offlineOnlyMode
      );
      setGuideRoute(guide);
      saveActiveGuideRoute(guide);
      const kmStr = (guide.totalDistanceMeters / 1000).toFixed(1);
      showToast(
        usedTrackRetrace
          ? `Regreso seguro activo (${kmStr} km siguiendo tu camino de vuelta).`
          : `Ruta de regreso al inicio lista (${kmStr} km).`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo calcular la ruta de regreso.');
    }
  };

  const totalHistoryDistanceMeters = rides.reduce((sum, r) => sum + (r.distanceMeters || 0), 0);
  const overdueMaintenanceCount = getAllBikesOverdueCount(
    bikeGarage,
    rides,
    tracker.distanceMeters,
    odometerLayout.baseTotalKm || 0
  );

  const handleSaveFinishedRide = async (
    title: string,
    region: string,
    openRecapVideo = false,
    extraMeta?: {
      terrainTag?: RideTerrainTag;
      notes?: string;
      bikeId?: string;
      bikeName?: string;
    }
  ) => {
    const weatherSummary = weather
      ? `${weather.conditionLabel}, ${Math.round(weather.temperatureC)}°C, viento ${Math.round(weather.windKmh)} km/h`
      : '';
    const { ride, photos } = await tracker.finishAndSaveRide(
      title,
      region,
      weatherSummary,
      extraMeta
    );
    await refreshLocalRides();

    let rideToSync = ride;
    let savedInDrive = false;
    if (driveToken && isOnline && !offlineOnlyMode) {
      try {
        const res = await backupRideToDrive(driveToken, ride, photos, { overwriteExisting: false });
        rideToSync = { ...ride, driveFolderId: res.folderId, driveSyncedAt: Date.now() };
        await saveRideLocal(rideToSync);
        savedInDrive = true;
      } catch {
        // Drive backup can still be retried manually from Historial
      }
    }

    if (user && isOnline && !offlineOnlyMode) {
      setIsSyncing(true);
      try {
        await syncRideToCloud(user, rideToSync, photos, {
          syncPhotos: Boolean(riderPrefs.syncPhotosToFirebase),
        });
        await refreshLocalRides();
        showToast(
          savedInDrive
            ? 'Recorrido guardado en Firebase y fotos/videos respaldados en Google Drive.'
            : photos.length > 0 && !riderPrefs.syncPhotosToFirebase
              ? 'Recorrido sincronizado en Firebase (fotos guardadas en tu teléfono).'
              : 'Recorrido guardado y sincronizado en la nube.'
        );
      } catch {
        showToast(
          savedInDrive
            ? 'Guardado localmente y en Google Drive.'
            : 'Guardado localmente. Se sincronizará cuando vuelva la conexión.'
        );
      } finally {
        setIsSyncing(false);
      }
    } else {
      showToast('Recorrido guardado offline en tu dispositivo.');
    }
    if (openRecapVideo) {
      setAutoOpenRecapRideId(ride.id);
    }
    setIsOdometerFullscreen(false);
    setActiveTab('history');
  };

  const handleDeleteRide = async (rideId: string) => {
    await deleteRideLocal(rideId);
    await refreshLocalRides();
    if (user && isOnline && !offlineOnlyMode) {
      try {
        await deleteRideFromCloud(user, rideId);
      } catch {
        // Ignore if ride was local-only
      }
    }
    showToast('Recorrido eliminado del dispositivo.');
  };

  const handleRidesPhotosSynced = async (
    updatedRides: Ride[],
    rawFilesByPhotoId?: Map<string, File>,
    summaryMsg?: string
  ) => {
    await refreshLocalRides();
    let syncedCloud = 0;
    let syncedDrive = 0;

    for (const ride of updatedRides) {
      const photos = await getPhotosForRideLocal(ride.id);
      let updated: Ride = { ...ride, photoCount: photos.length, synced: false };
      await saveRideLocal(updated);

      if (driveToken && isOnline && !offlineOnlyMode) {
        try {
          const res = await backupRideToDrive(driveToken, updated, photos, {
            overwriteExisting: false,
            rawFilesByPhotoId,
          });
          updated = { ...updated, driveFolderId: res.folderId, driveSyncedAt: Date.now() };
          await saveRideLocal(updated);
          syncedDrive++;
        } catch {
          // Retry available in Historial
        }
      }

      if (user && isOnline && !offlineOnlyMode) {
        try {
          await syncRideToCloud(user, updated, photos, {
            syncPhotos: Boolean(riderPrefs.syncPhotosToFirebase),
          });
          syncedCloud++;
        } catch {
          // Will sync later when online
        }
      }
    }

    await refreshLocalRides();
    if (summaryMsg) {
      const extra =
        syncedDrive > 0
          ? ' También respaldadas en calidad original en Google Drive.'
          : syncedCloud > 0
            ? ' Sincronizadas en la nube.'
            : ' Guardadas offline en tu mapa.';
      showToast(`${summaryMsg}${extra}`);
    }
  };

  return (
    <div
      className={`relative min-h-screen flex flex-col text-slate-900 dark:text-slate-100 transition-colors duration-200 ${
        showGlobalWallpaper ? 'bg-slate-950' : 'bg-[#F6F7F9] dark:bg-[#090E17]'
      }`}
    >
      {showGlobalWallpaper && activeWallpaperUrl && (
        <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden" aria-hidden="true">
          <img
            src={activeWallpaperUrl}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover scale-105"
            style={wallpaper.blurPx > 0 ? { filter: `blur(${wallpaper.blurPx}px)` } : undefined}
          />
          <div
            className="absolute inset-0"
            style={{ backgroundColor: `rgba(9, 14, 23, ${wallpaper.dimPct / 100})` }}
          />
        </div>
      )}

      <div className="relative z-10 flex flex-col flex-1">
      <Header
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        user={user}
        isSyncing={isSyncing}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
        onSyncNow={() => user && void handleCloudSync(user, false)}
      />

      {/* Secondary Workspace Controls (Theme Auto/Day/Night, Offline Toggle & PWA Install) */}
      <div
        className={`border-b border-slate-200/70 dark:border-slate-800/80 ${
          showGlobalWallpaper
            ? 'bg-white/80 dark:bg-slate-950/70 backdrop-blur-md'
            : 'bg-white/60 dark:bg-slate-900/40'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="inline-flex items-center rounded-xl bg-slate-200/70 dark:bg-slate-800 p-0.5">
              <button
                type="button"
                onClick={() => void handleChangeTheme('auto')}
                title={
                  solarWindow
                    ? `Automático solar: atardecer ${solarWindow.sunsetLabel} · amanecer ${solarWindow.sunriseLabel}`
                    : 'Automático según atardecer/amanecer solar'
                }
                className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                  preference === 'auto'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Sunrise className="w-3.5 h-3.5" />
                Auto ({isDark ? 'Noche' : 'Día'})
              </button>
              <button
                type="button"
                onClick={() => void handleChangeTheme('light')}
                aria-label="Modo Día"
                className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                  preference === 'light'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                Día
              </button>
              <button
                type="button"
                onClick={() => void handleChangeTheme('dark')}
                aria-label="Modo Noche"
                className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                  preference === 'dark'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                Noche
              </button>
            </div>

            <button
              type="button"
              onClick={() => setOfflineOnlyMode((prev) => !prev)}
              className={`min-h-[34px] px-3 py-1 rounded-xl border text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors ${
                offlineOnlyMode
                  ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <WifiOff className="w-3.5 h-3.5" />
              {offlineOnlyMode ? 'Offline: Activo' : 'Modo Offline'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <PWAInstallButton />
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-10">
        {activeTab === 'odometer' && (
          <OdometerCockpit
            status={tracker.status}
            gps={tracker.gps}
            trackPoints={tracker.trackPoints}
            photos={tracker.photos}
            elapsedSeconds={tracker.elapsedSeconds}
            movingSeconds={tracker.movingSeconds}
            distanceMeters={tracker.distanceMeters}
            avgSpeedKmh={tracker.avgSpeedKmh}
            maxSpeedKmh={tracker.maxSpeedKmh}
            elevationGainM={tracker.elevationGainM}
            elevationLossM={tracker.elevationLossM}
            minAltitudeM={tracker.minAltitudeM}
            maxAltitudeM={tracker.maxAltitudeM}
            currentGradePct={tracker.currentGradePct}
            guideRoute={guideRoute}
            guideStatus={tracker.guideStatus}
            activeReminder={tracker.activeReminder}
            onDismissReminder={tracker.dismissReminder}
            onImportGpxFile={handleImportGpxGuideFile}
            onClearGuideRoute={handleClearGuideRoute}
            onOpenRoutePlanner={handleOpenRoutePlanner}
            onReturnToStart={handleReturnToStart}
            riderPrefs={riderPrefs}
            bikeGarage={bikeGarage}
            onSelectActiveBike={handleSelectActiveBike}
            overdueMaintenanceCount={overdueMaintenanceCount}
            autoPauseEnabled={tracker.autoPauseEnabled}
            onToggleAutoPause={tracker.setAutoPauseEnabled}
            wakeLockActive={tracker.wakeLockActive}
            onToggleWakeLock={tracker.toggleWakeLock}
            onStart={tracker.startRide}
            onPause={tracker.pauseRide}
            onResume={tracker.resumeRide}
            onDiscard={tracker.discardRide}
            onAddPhoto={tracker.addGeolocatedPhoto}
            onSaveRide={handleSaveFinishedRide}
            weather={weather}
            onOpenWeatherTab={() => setActiveTab('weather')}
            onOpenMapTab={() => {
              setIsOdometerFullscreen(false);
              setActiveTab('map');
            }}
            isFullscreen={isOdometerFullscreen}
            onSetFullscreen={setIsOdometerFullscreen}
            isDark={isDark}
            odometerTheme={odometerTheme}
            onChangeOdometerTheme={handleChangeOdometerTheme}
            wallpaper={wallpaper}
            onChangeWallpaper={handleChangeWallpaper}
            odometerLayout={odometerLayout}
            totalHistoryDistanceMeters={totalHistoryDistanceMeters}
            onOpenSettings={() => setActiveTab('settings')}
            onSelectPhoto={setSelectedPhoto}
          />
        )}

        {activeTab === 'map' && (
          <OfflineMapView
            isDark={isDark}
            gpsLat={tracker.gps.lat}
            gpsLng={tracker.gps.lng}
            gpsAccuracyM={tracker.gps.accuracyM}
            trackerStatus={tracker.status}
            liveSpeedKmh={tracker.gps.speedKmh}
            liveDistanceMeters={tracker.distanceMeters}
            trackPoints={tracker.trackPoints}
            trackColorMode={riderPrefs.trackColorMode}
            onChangeTrackColorMode={handleChangeTrackColorMode}
            guideRoute={guideRoute}
            guideStatus={tracker.guideStatus}
            onImportGpxFile={handleImportGpxGuideFile}
            onClearGuideRoute={handleClearGuideRoute}
            onReturnToStart={handleReturnToStart}
            onOpenOdometerFullscreen={() => {
              setActiveTab('odometer');
              setIsOdometerFullscreen(true);
            }}
            plannedRoutes={plannedRoutes}
            onSavePlannedRoute={handleSavePlannedRoute}
            onDeletePlannedRoute={handleDeletePlannedRoute}
            onFollowPlannedRoute={handleFollowPlannedRoute}
            customMarkers={customMarkers}
            onSaveCustomMarker={handleSaveCustomMarker}
            onDeleteCustomMarker={handleDeleteCustomMarker}
            onNotify={showToast}
            autoStartPlannerTrigger={autoStartPlannerTrigger}
            savedRides={rides}
            photos={tracker.photos}
            offlineOnlyMode={offlineOnlyMode}
            onToggleOfflineOnly={setOfflineOnlyMode}
            layerStyle={layerStyle}
            onChangeLayerStyle={setLayerStyle}
            onSelectPhoto={setSelectedPhoto}
          />
        )}

        {activeTab === 'history' && (
          <HistoryView
            rides={rides}
            isSignedIn={!!user}
            userId={user?.uid ?? null}
            driveToken={driveToken}
            isSyncing={isSyncing}
            offlineOnlyMode={offlineOnlyMode}
            onSyncAll={() => user && void handleCloudSync(user, false)}
            onConnectDrive={handleSignIn}
            onRefreshLocalRides={refreshLocalRides}
            onNotify={showToast}
            onDeleteRide={handleDeleteRide}
            onRidesPhotosSynced={handleRidesPhotosSynced}
            isDark={isDark}
            layerStyle={layerStyle}
            riderPrefs={riderPrefs}
            bikeGarage={bikeGarage}
            onUpdateRideDetails={handleUpdateRideDetails}
            onChangeTrackColorMode={handleChangeTrackColorMode}
            onUpdateGoals={handleUpdateGoals}
            onFollowRideAsGuide={handleFollowRideAsGuide}
            onSelectPhoto={setSelectedPhoto}
            autoOpenRecapRideId={autoOpenRecapRideId}
            onClearAutoOpenRecap={() => setAutoOpenRecapRideId(null)}
          />
        )}

        {activeTab === 'weather' && (
          <WeatherView
            weather={weather}
            loading={weatherLoading}
            onRefresh={() => void refreshWeather()}
            gpsLat={tracker.gps.lat}
            gpsLng={tracker.gps.lng}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            odometerTheme={odometerTheme}
            onChangeOdometerTheme={handleChangeOdometerTheme}
            wallpaper={wallpaper}
            onChangeWallpaper={handleChangeWallpaper}
            odometerLayout={odometerLayout}
            onChangeOdometerLayout={handleChangeOdometerLayout}
            totalHistoryDistanceMeters={totalHistoryDistanceMeters}
            activeRideDistanceMeters={tracker.distanceMeters}
            rides={rides}
            riderPrefs={riderPrefs}
            onChangeRiderPrefs={handleChangeRiderPrefs}
            bikeGarage={bikeGarage}
            onChangeBikeGarage={handleChangeBikeGarage}
            themePreference={preference}
            isDark={isDark}
            solarWindow={solarWindow}
            onChangeThemePreference={(next) => void handleChangeTheme(next)}
            autoPauseEnabled={tracker.autoPauseEnabled}
            onToggleAutoPause={tracker.setAutoPauseEnabled}
            wakeLockActive={tracker.wakeLockActive}
            onToggleWakeLock={(enabled) => void tracker.toggleWakeLock(enabled)}
            batterySaverMode={batterySaverMode}
            onToggleBatterySaver={handleToggleBatterySaver}
            installedAppInfo={installedAppInfo}
            availableUpdate={availableUpdate}
            checkingUpdate={checkingUpdate}
            onCheckForUpdates={() => void handleCheckForUpdates(false)}
            onOpenUpdateModal={() => {
              if (availableUpdate) setShowUpdateModal(true);
            }}
            onBackToOdometer={() => setActiveTab('odometer')}
          />
        )}
      </main>

      <MobileNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        alertCount={weather?.alerts.length ?? 0}
      />

      <OfflineIndicator offlineOnlyMode={offlineOnlyMode} />

      {/* Toast */}
      {toastMsg && (
        <div className="fixed top-16 right-4 z-50 max-w-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-4 py-2.5 text-xs font-semibold shadow-lg">
          {toastMsg}
        </div>
      )}

      {/* Native Android In-App Update Modal */}
      {showUpdateModal && availableUpdate && (
        <AppUpdateBanner
          updateInfo={availableUpdate}
          onDismiss={() => setShowUpdateModal(false)}
          onNotify={showToast}
        />
      )}

      {/* Geolocated Photo & Video Viewer Modal */}
      {selectedPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setSelectedPhoto(null)}
        >
          <div
            className="max-w-lg w-full rounded-2xl overflow-hidden border border-slate-700 bg-slate-900 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative bg-black min-h-[220px] max-h-[65vh] flex items-center justify-center">
              {selectedPhoto.mediaType === 'video' ? (
                selectedVideoUrl ? (
                  <video
                    src={selectedVideoUrl}
                    poster={selectedPhoto.dataUrl}
                    controls
                    autoPlay
                    playsInline
                    className="max-h-[65vh] w-full object-contain"
                  />
                ) : (
                  <div className="relative w-full flex flex-col items-center justify-center p-6 text-center space-y-3">
                    <img
                      src={selectedPhoto.dataUrl}
                      alt={selectedPhoto.caption || 'Video en ruta'}
                      className="max-h-[45vh] w-auto object-contain opacity-45 rounded-lg"
                    />
                    {loadingVideo ? (
                      <p className="text-xs font-semibold text-sky-300">Cargando video...</p>
                    ) : (
                      <div className="space-y-2">
                        {videoError && <p className="text-xs text-amber-300">{videoError}</p>}
                        {selectedPhoto.driveFileId && !driveToken && (
                          <GoogleSignInButton
                            compact
                            label="Conectar Google Drive"
                            onClick={() => void handleSignIn()}
                          />
                        )}
                      </div>
                    )}
                  </div>
                )
              ) : (
                <img
                  src={selectedPhoto.dataUrl}
                  alt={selectedPhoto.caption || 'Foto geolocalizada'}
                  referrerPolicy="no-referrer"
                  className="max-h-[65vh] w-auto object-contain"
                />
              )}
              <button
                type="button"
                onClick={() => setSelectedPhoto(null)}
                aria-label="Cerrar"
                className="absolute top-3 right-3 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 space-y-1">
              <p className="text-sm font-bold">
                {selectedPhoto.caption || (selectedPhoto.mediaType === 'video' ? 'Video en ruta' : 'Foto en ruta')}
              </p>
              <p className="text-xs text-slate-300 font-mono tabular-nums">
                {selectedPhoto.lat.toFixed(5)}, {selectedPhoto.lng.toFixed(5)} · Altitud {selectedPhoto.altitudeM} m ·{' '}
                {new Date(selectedPhoto.capturedAt).toLocaleString('es-AR')}
              </p>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
