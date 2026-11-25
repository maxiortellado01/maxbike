import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Moon, Sun, Sunrise, WifiOff, X } from 'lucide-react';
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
import { googleLogout, googleSignIn, initAuth, subscribeDriveToken } from './firebase';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useRideTracker } from './hooks/useRideTracker';
import { useThemeMode } from './hooks/useThemeMode';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import {
  deleteRideFromCloud,
  ensureUserProfile,
  pullCloudRidesToLocal,
  syncAllPendingRides,
  syncRideToCloud,
  updateUserThemePreference,
} from './services/cloudSync';
import { backupRideToDrive, fetchDriveFileBlob } from './services/driveBackup';
import {
  deleteRideLocal,
  getAllRidesLocal,
  getPhotosForRideLocal,
  getVideoBlobLocal,
  saveRideLocal,
  saveVideoBlobLocal,
} from './services/offlineDb';
import { fetchRealtimeWeather } from './services/weatherService';
import type {
  AppTab,
  MapLayerStyle,
  OdometerLayoutConfig,
  OdometerThemeId,
  Ride,
  RidePhoto,
  ThemePreference,
  WeatherSnapshot,
} from './types/ride';

const ODO_THEME_STORAGE_KEY = 'maxbike_odo_theme';
const ODO_LAYOUT_STORAGE_KEY = 'maxbike_odo_layout';
const BATTERY_SAVER_STORAGE_KEY = 'maxbike_battery_saver';
const VALID_ODO_THEMES: OdometerThemeId[] = ['classic', 'casio', 'neon', 'rally', 'titanium'];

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
  const [offlineOnlyMode, setOfflineOnlyMode] = useState(false);
  const [layerStyle, setLayerStyle] = useState<MapLayerStyle>('standard');
  const [odometerTheme, setOdometerTheme] = useState<OdometerThemeId>(readInitialOdoTheme);
  const [odometerLayout, setOdometerLayout] = useState<OdometerLayoutConfig>(readInitialOdoLayout);
  const [batterySaverMode, setBatterySaverMode] = useState<boolean>(readInitialBatterySaver);

  const [weather, setWeather] = useState<WeatherSnapshot | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [selectedPhoto, setSelectedPhoto] = useState<RidePhoto | null>(null);
  const [selectedVideoUrl, setSelectedVideoUrl] = useState<string | null>(null);
  const [loadingVideo, setLoadingVideo] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const isOnline = useOnlineStatus();
  const { preference, setPreference, isDark } = useThemeMode();
  const tracker = useRideTracker(user?.uid ?? null, batterySaverMode);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 4500);
  }, []);

  const refreshLocalRides = useCallback(async () => {
    const items = await getAllRidesLocal();
    setRides(items);
    return items;
  }, []);

  // Load local rides immediately on boot (works offline)
  useEffect(() => {
    void refreshLocalRides();
  }, [refreshLocalRides]);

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

  const handleCloudSync = useCallback(
    async (targetUser: User, silent = false) => {
      if (!navigator.onLine || offlineOnlyMode) return;
      setIsSyncing(true);
      try {
        const remotePref = await ensureUserProfile(targetUser, preference);
        if (remotePref !== preference) {
          setPreference(remotePref);
        }
        const currentLocal = await getAllRidesLocal();
        const uploaded = await syncAllPendingRides(targetUser, currentLocal);
        await pullCloudRidesToLocal(targetUser);
        await refreshLocalRides();
        if (!silent) {
          showToast(
            uploaded > 0
              ? `Sincronizado: ${uploaded} recorridos subidos y tu historial actualizado.`
              : 'Historial en la nube sincronizado.'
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
    [offlineOnlyMode, preference, refreshLocalRides, setPreference, showToast]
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
    } catch {
      showToast('No se pudo completar el inicio de sesión con Google.');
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
  };

  const handleChangeOdometerLayout = (next: OdometerLayoutConfig) => {
    const normalized = normalizeOdometerLayout(next);
    setOdometerLayout(normalized);
    try {
      localStorage.setItem(ODO_LAYOUT_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // Ignore storage quota errors
    }
  };

  const handleToggleBatterySaver = (enabled: boolean) => {
    setBatterySaverMode(enabled);
    try {
      localStorage.setItem(BATTERY_SAVER_STORAGE_KEY, String(enabled));
    } catch {
      // Ignore storage quota errors
    }
  };

  const totalHistoryDistanceMeters = rides.reduce((sum, r) => sum + (r.distanceMeters || 0), 0);

  const handleSaveFinishedRide = async (title: string, region: string) => {
    const weatherSummary = weather
      ? `${weather.conditionLabel}, ${Math.round(weather.temperatureC)}°C, viento ${Math.round(weather.windKmh)} km/h`
      : '';
    const { ride, photos } = await tracker.finishAndSaveRide(title, region, weatherSummary);
    await refreshLocalRides();

    let savedInDrive = false;
    if (driveToken && isOnline && !offlineOnlyMode) {
      try {
        const res = await backupRideToDrive(driveToken, ride, photos, { overwriteExisting: false });
        await saveRideLocal({ ...ride, driveFolderId: res.folderId, driveSyncedAt: Date.now() });
        savedInDrive = true;
      } catch {
        // Drive backup can still be retried manually from Historial
      }
    }

    if (user && isOnline && !offlineOnlyMode) {
      setIsSyncing(true);
      try {
        await syncRideToCloud(user, ride, photos);
        await refreshLocalRides();
        showToast(
          savedInDrive
            ? 'Recorrido y fotos guardados en la nube y en tu Google Drive.'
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
      const updated: Ride = { ...ride, photoCount: photos.length, synced: false };
      await saveRideLocal(updated);

      if (driveToken && isOnline && !offlineOnlyMode) {
        try {
          const res = await backupRideToDrive(driveToken, updated, photos, {
            overwriteExisting: false,
            rawFilesByPhotoId,
          });
          await saveRideLocal({ ...updated, driveFolderId: res.folderId, driveSyncedAt: Date.now() });
          syncedDrive++;
        } catch {
          // Retry available in Historial
        }
      }

      if (user && isOnline && !offlineOnlyMode) {
        try {
          await syncRideToCloud(user, updated, photos);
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
    <div className="min-h-screen flex flex-col bg-[#F6F7F9] dark:bg-[#090E17] text-slate-900 dark:text-slate-100 transition-colors duration-200">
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
      <div className="border-b border-slate-200/70 dark:border-slate-800/80 bg-white/60 dark:bg-slate-900/40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="inline-flex items-center rounded-xl bg-slate-200/70 dark:bg-slate-800 p-0.5">
              <button
                type="button"
                onClick={() => void handleChangeTheme('auto')}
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
            isDark={isDark}
            offlineOnlyMode={offlineOnlyMode}
            layerStyle={layerStyle}
            odometerTheme={odometerTheme}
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
            trackPoints={tracker.trackPoints}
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
            onSelectPhoto={setSelectedPhoto}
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
            odometerLayout={odometerLayout}
            onChangeOdometerLayout={handleChangeOdometerLayout}
            totalHistoryDistanceMeters={totalHistoryDistanceMeters}
            themePreference={preference}
            isDark={isDark}
            onChangeThemePreference={(next) => void handleChangeTheme(next)}
            autoPauseEnabled={tracker.autoPauseEnabled}
            onToggleAutoPause={tracker.setAutoPauseEnabled}
            wakeLockActive={tracker.wakeLockActive}
            onToggleWakeLock={(enabled) => void tracker.toggleWakeLock(enabled)}
            batterySaverMode={batterySaverMode}
            onToggleBatterySaver={handleToggleBatterySaver}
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
  );
}
