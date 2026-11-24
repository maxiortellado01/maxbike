import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { Moon, Sun, Sunrise, WifiOff, X } from 'lucide-react';
import { Header } from './components/Header';
import { HistoryView } from './components/HistoryView';
import { MobileNav } from './components/MobileNav';
import { OdometerCockpit } from './components/OdometerCockpit';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OfflineMapView } from './components/OfflineMapView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { WeatherView } from './components/WeatherView';
import { auth, googleProvider } from './firebase';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useRideTracker } from './hooks/useRideTracker';
import { useThemeMode } from './hooks/useThemeMode';
import {
  deleteRideFromCloud,
  ensureUserProfile,
  pullCloudRidesToLocal,
  syncAllPendingRides,
  syncRideToCloud,
  updateUserThemePreference,
} from './services/cloudSync';
import { deleteRideLocal, getAllRidesLocal, getPhotosForRideLocal, saveRideLocal } from './services/offlineDb';
import { fetchRealtimeWeather } from './services/weatherService';
import type { AppTab, MapLayerStyle, Ride, RidePhoto, ThemePreference, WeatherSnapshot } from './types/ride';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('odometer');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [rides, setRides] = useState<Ride[]>([]);
  const [offlineOnlyMode, setOfflineOnlyMode] = useState(false);
  const [layerStyle, setLayerStyle] = useState<MapLayerStyle>('standard');

  const [weather, setWeather] = useState<WeatherSnapshot | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [selectedPhoto, setSelectedPhoto] = useState<RidePhoto | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const isOnline = useOnlineStatus();
  const { preference, setPreference, isDark } = useThemeMode();
  const tracker = useRideTracker(user?.uid ?? null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 4000);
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

  // Auth listener & cloud sync
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return () => unsub();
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
      void refreshWeather();
    }, 10 * 60_000);
    return () => clearInterval(timer);
  }, [tracker.gps.hasLock, offlineOnlyMode]);

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Sesión iniciada correctamente.');
    } catch {
      showToast('No se pudo completar el inicio de sesión con Google.');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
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

  const handleSaveFinishedRide = async (title: string, region: string) => {
    const weatherSummary = weather
      ? `${weather.conditionLabel}, ${Math.round(weather.temperatureC)}°C, viento ${Math.round(weather.windKmh)} km/h`
      : '';
    const { ride, photos } = await tracker.finishAndSaveRide(title, region, weatherSummary);
    await refreshLocalRides();

    if (user && isOnline && !offlineOnlyMode) {
      setIsSyncing(true);
      try {
        await syncRideToCloud(user, ride, photos);
        await refreshLocalRides();
        showToast('Recorrido guardado y sincronizado en la nube.');
      } catch {
        showToast('Guardado localmente. Se sincronizará cuando vuelva la conexión.');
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
    showToast('Recorrido eliminado.');
  };

  const handlePhotoAddedToRide = async (ride: Ride, _photo: RidePhoto) => {
    const photos = await getPhotosForRideLocal(ride.id);
    const updated: Ride = { ...ride, photoCount: photos.length, synced: false };
    await saveRideLocal(updated);
    await refreshLocalRides();
    if (user && isOnline && !offlineOnlyMode) {
      try {
        await syncRideToCloud(user, updated, photos);
        await refreshLocalRides();
        showToast('Foto geolocalizada sincronizada.');
      } catch {
        showToast('Foto guardada localmente.');
      }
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
            isSyncing={isSyncing}
            onSyncAll={() => user && void handleCloudSync(user, false)}
            onDeleteRide={handleDeleteRide}
            onPhotoAddedToRide={handlePhotoAddedToRide}
            isDark={isDark}
            offlineOnlyMode={offlineOnlyMode}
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

      {/* Geolocated Photo Viewer Modal */}
      {selectedPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setSelectedPhoto(null)}
        >
          <div
            className="max-w-lg w-full rounded-2xl overflow-hidden border border-slate-700 bg-slate-900 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative bg-black max-h-[65vh] flex items-center justify-center">
              <img
                src={selectedPhoto.dataUrl}
                alt={selectedPhoto.caption || 'Foto geolocalizada'}
                referrerPolicy="no-referrer"
                className="max-h-[65vh] w-auto object-contain"
              />
              <button
                type="button"
                onClick={() => setSelectedPhoto(null)}
                aria-label="Cerrar foto"
                className="absolute top-3 right-3 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 space-y-1">
              <p className="text-sm font-bold">{selectedPhoto.caption || 'Foto en ruta'}</p>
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
