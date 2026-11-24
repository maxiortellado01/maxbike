import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { BackgroundGeolocationPlugin, Location as BgLocation } from '@capacitor-community/background-geolocation';
import { detectProvinceFromCoords } from '../data/argentinaRegions';
import { computeTrackStats, haversineMeters } from '../services/geoMath';
import { compressPhotoToDataUrl } from '../services/imageUtils';
import { savePhotoLocal, saveRideLocal } from '../services/offlineDb';
import { fetchElevationFallback } from '../services/weatherService';
import type { Ride, RidePhoto, TrackPoint } from '../types/ride';

const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation');

export type TrackerStatus = 'idle' | 'recording' | 'paused';

export interface LiveGpsState {
  lat: number | null;
  lng: number | null;
  altitudeM: number | null;
  accuracyM: number | null;
  speedKmh: number;
  heading: number | null;
  lastUpdateTs: number | null;
  error: string | null;
  hasLock: boolean;
  isNativeBackground: boolean;
}

export function useRideTracker(userId: string | null) {
  const isNative = Capacitor.isNativePlatform();
  const [status, setStatus] = useState<TrackerStatus>('idle');
  const [autoPauseEnabled, setAutoPauseEnabled] = useState(true);
  const [wakeLockActive, setWakeLockActive] = useState(false);

  const [gps, setGps] = useState<LiveGpsState>({
    lat: null,
    lng: null,
    altitudeM: null,
    accuracyM: null,
    speedKmh: 0,
    heading: null,
    lastUpdateTs: null,
    error: null,
    hasLock: false,
    isNativeBackground: isNative,
  });

  const [trackPoints, setTrackPoints] = useState<TrackPoint[]>([]);
  const [photos, setPhotos] = useState<RidePhoto[]>([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [movingSeconds, setMovingSeconds] = useState(0);
  const [distanceMeters, setDistanceMeters] = useState(0);
  const [maxSpeedKmh, setMaxSpeedKmh] = useState(0);
  const [elevationGainM, setElevationGainM] = useState(0);
  const [elevationLossM, setElevationLossM] = useState(0);
  const [minAltitudeM, setMinAltitudeM] = useState<number | null>(null);
  const [maxAltitudeM, setMaxAltitudeM] = useState<number | null>(null);
  const [currentGradePct, setCurrentGradePct] = useState(0);

  const activeRideIdRef = useRef<string>('');
  const startedAtRef = useRef<number>(0);
  const pausedAtRef = useRef<number | null>(null);
  const pausedAccumMsRef = useRef<number>(0);
  const movingAccumMsRef = useRef<number>(0);
  const lastMovingTickTsRef = useRef<number | null>(null);

  const statusRef = useRef<TrackerStatus>('idle');
  const autoPauseRef = useRef<boolean>(true);
  const lastSpeedRef = useRef<number>(0);
  const lastElevationFetchTsRef = useRef<number>(0);
  const cachedFallbackAltRef = useRef<number | null>(null);
  const eleWindowRef = useRef<number[]>([]);
  const wakeLockSentinelRef = useRef<{ release: () => Promise<void> } | null>(null);
  const bgWatcherIdRef = useRef<string | null>(null);

  statusRef.current = status;
  autoPauseRef.current = autoPauseEnabled;

  const processIncomingPosition = useCallback(
    (coords: {
      latitude: number;
      longitude: number;
      altitude: number | null;
      accuracy: number | null;
      speed: number | null;
      heading: number | null;
      timestamp: number;
    }) => {
      const { latitude, longitude, altitude, accuracy, speed, heading, timestamp } = coords;
      const nowTs = timestamp || Date.now();

      let rawEle: number | null = typeof altitude === 'number' && Number.isFinite(altitude) ? altitude : null;
      if (rawEle === null) {
        if (cachedFallbackAltRef.current !== null) {
          rawEle = cachedFallbackAltRef.current;
        }
        if (nowTs - lastElevationFetchTsRef.current > 20_000) {
          lastElevationFetchTsRef.current = nowTs;
          void fetchElevationFallback(latitude, longitude).then((fetched) => {
            if (fetched !== null) {
              cachedFallbackAltRef.current = fetched;
            }
          });
        }
      }

      let smoothedEle = rawEle ?? 0;
      if (rawEle !== null) {
        eleWindowRef.current = [...eleWindowRef.current.slice(-3), rawEle];
        smoothedEle =
          eleWindowRef.current.reduce((acc, v) => acc + v, 0) / eleWindowRef.current.length;
      }

      const rawSpeedKmh =
        typeof speed === 'number' && Number.isFinite(speed) && speed >= 0 ? speed * 3.6 : 0;

      setGps({
        lat: latitude,
        lng: longitude,
        altitudeM: rawEle !== null ? Math.round(smoothedEle) : null,
        accuracyM: typeof accuracy === 'number' ? Math.round(accuracy) : null,
        speedKmh: Number(rawSpeedKmh.toFixed(1)),
        heading: typeof heading === 'number' && Number.isFinite(heading) ? heading : null,
        lastUpdateTs: nowTs,
        error: null,
        hasLock: true,
        isNativeBackground: isNative,
      });

      lastSpeedRef.current = rawSpeedKmh;

      if (statusRef.current !== 'recording') return;

      // Reject low-accuracy fixes (> 45 m)
      if (typeof accuracy === 'number' && accuracy > 45) return;

      // Update moving time accurately from real GPS timestamps (survives background throttling)
      if (lastMovingTickTsRef.current !== null) {
        const dtMs = Math.max(0, nowTs - lastMovingTickTsRef.current);
        if (dtMs > 0 && dtMs < 120_000 && (!autoPauseRef.current || rawSpeedKmh >= 1.5)) {
          movingAccumMsRef.current += dtMs;
          setMovingSeconds(Math.floor(movingAccumMsRef.current / 1000));
        }
      }
      lastMovingTickTsRef.current = nowTs;

      setTrackPoints((prev) => {
        const last = prev[prev.length - 1];
        let computedSpeedKmh = rawSpeedKmh;

        if (last) {
          const dist = haversineMeters(last.lat, last.lng, latitude, longitude);
          const dtSec = Math.max(0.5, (nowTs - last.ts) / 1000);
          const impliedSpeedKmh = (dist / dtSec) * 3.6;

          // Reject impossible GPS teleport spikes (> 95 km/h)
          if (impliedSpeedKmh > 95) {
            return prev;
          }
          if (rawSpeedKmh === 0 && dist > 2.5) {
            computedSpeedKmh = impliedSpeedKmh;
          }
          // Ignore stationary micro-drift
          if (dist < 2.2 && computedSpeedKmh < 1.2) {
            return prev;
          }

          if (dist >= 15) {
            const grade = ((smoothedEle - last.ele) / dist) * 100;
            setCurrentGradePct(Number(Math.max(-35, Math.min(35, grade)).toFixed(1)));
          }
        }

        lastSpeedRef.current = computedSpeedKmh;
        const nextPoint: TrackPoint = {
          lat: latitude,
          lng: longitude,
          ele: Number(smoothedEle.toFixed(1)),
          ts: nowTs,
          spd: Number(computedSpeedKmh.toFixed(1)),
          acc: typeof accuracy === 'number' ? Math.round(accuracy) : undefined,
        };

        const nextTrack = [...prev, nextPoint];
        const stats = computeTrackStats(nextTrack);
        setDistanceMeters(stats.distanceMeters);
        setElevationGainM(stats.elevationGainM);
        setElevationLossM(stats.elevationLossM);
        setMinAltitudeM(stats.minAltitudeM);
        setMaxAltitudeM(stats.maxAltitudeM);
        setMaxSpeedKmh(stats.maxSpeedKmh);

        return nextTrack;
      });
    },
    [isNative]
  );

  // Foreground browser geolocation watch (always active for map/weather and web PWA mode)
  useEffect(() => {
    if (!('geolocation' in navigator)) {
      if (!isNative) {
        setGps((prev) => ({
          ...prev,
          error: 'Tu navegador no soporta geolocalización GPS.',
        }));
      }
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        // When native background watcher is actively recording, avoid duplicate events
        if (isNative && bgWatcherIdRef.current !== null) return;
        processIncomingPosition({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          altitude: pos.coords.altitude,
          accuracy: pos.coords.accuracy,
          speed: pos.coords.speed,
          heading: pos.coords.heading,
          timestamp: pos.timestamp || Date.now(),
        });
      },
      (err) => {
        if (isNative && bgWatcherIdRef.current !== null) return;
        let message = 'No se pudo obtener señal GPS.';
        if (err.code === err.PERMISSION_DENIED) {
          message = 'Permiso de ubicación GPS denegado. Habilitalo para usar el odómetro.';
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          message = 'Señal GPS no disponible en este momento.';
        } else if (err.code === err.TIMEOUT) {
          message = 'Buscando satélites GPS...';
        }
        setGps((prev) => ({ ...prev, error: message }));
      },
      {
        enableHighAccuracy: true,
        maximumAge: 1000,
        timeout: 15000,
      }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [isNative, processIncomingPosition]);

  // Native Android/iOS Background Geolocation Watcher when recording in Capacitor APK
  const startNativeBackgroundWatcher = useCallback(async () => {
    if (!isNative || bgWatcherIdRef.current !== null) return;
    try {
      const id = await BackgroundGeolocation.addWatcher(
        {
          backgroundTitle: 'MaxBike · Odómetro GPS activo',
          backgroundMessage: 'Registrando kilómetros, ruta y altitud con pantalla bloqueada.',
          requestPermissions: true,
          stale: false,
          distanceFilter: 2,
        },
        (location?: BgLocation, error?: { code?: string; message?: string }) => {
          if (error) {
            if (error.code === 'NOT_AUTHORIZED') {
              setGps((prev) => ({
                ...prev,
                error: 'Habilitá el permiso de ubicación "Permitir siempre" en Ajustes para grabar con la pantalla bloqueada.',
              }));
            }
            return;
          }
          if (!location) return;
          processIncomingPosition({
            latitude: location.latitude,
            longitude: location.longitude,
            altitude: location.altitude,
            accuracy: location.accuracy,
            speed: location.speed,
            heading: location.bearing,
            timestamp: location.time || Date.now(),
          });
        }
      );
      bgWatcherIdRef.current = id;
    } catch {
      // Fallback gracefully to foreground geolocation if plugin unavailable
    }
  }, [isNative, processIncomingPosition]);

  const stopNativeBackgroundWatcher = useCallback(async () => {
    if (!isNative || bgWatcherIdRef.current === null) return;
    const id = bgWatcherIdRef.current;
    bgWatcherIdRef.current = null;
    try {
      await BackgroundGeolocation.removeWatcher({ id });
    } catch {
      // Ignore cleanup errors
    }
  }, [isNative]);

  useEffect(() => {
    return () => {
      void stopNativeBackgroundWatcher();
    };
  }, [stopNativeBackgroundWatcher]);

  // Wall-clock elapsed timer (stays exact even if backgrounded/locked)
  useEffect(() => {
    if (status !== 'recording') return;
    const timer = setInterval(() => {
      const now = Date.now();
      const elapsedMs = Math.max(0, now - startedAtRef.current - pausedAccumMsRef.current);
      setElapsedSeconds(Math.floor(elapsedMs / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [status]);

  const toggleWakeLock = useCallback(async (enable: boolean) => {
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    if (!nav.wakeLock) {
      setWakeLockActive(false);
      return;
    }
    try {
      if (enable) {
        wakeLockSentinelRef.current = await nav.wakeLock.request('screen');
        setWakeLockActive(true);
      } else if (wakeLockSentinelRef.current) {
        await wakeLockSentinelRef.current.release();
        wakeLockSentinelRef.current = null;
        setWakeLockActive(false);
      }
    } catch {
      setWakeLockActive(false);
    }
  }, []);

  const startRide = useCallback(() => {
    const rideId = `ride_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    activeRideIdRef.current = rideId;
    const now = Date.now();
    startedAtRef.current = now;
    pausedAtRef.current = null;
    pausedAccumMsRef.current = 0;
    movingAccumMsRef.current = 0;
    lastMovingTickTsRef.current = now;

    setElapsedSeconds(0);
    setMovingSeconds(0);
    setDistanceMeters(0);
    setMaxSpeedKmh(0);
    setElevationGainM(0);
    setElevationLossM(0);
    setCurrentGradePct(0);
    setPhotos([]);

    if (gps.lat !== null && gps.lng !== null) {
      const initialEle = gps.altitudeM ?? 0;
      setMinAltitudeM(initialEle);
      setMaxAltitudeM(initialEle);
      setTrackPoints([
        {
          lat: gps.lat,
          lng: gps.lng,
          ele: initialEle,
          ts: now,
          spd: gps.speedKmh,
          acc: gps.accuracyM ?? undefined,
        },
      ]);
    } else {
      setMinAltitudeM(null);
      setMaxAltitudeM(null);
      setTrackPoints([]);
    }

    setStatus('recording');
    void toggleWakeLock(true);
    void startNativeBackgroundWatcher();
  }, [gps, startNativeBackgroundWatcher, toggleWakeLock]);

  const pauseRide = useCallback(() => {
    pausedAtRef.current = Date.now();
    lastMovingTickTsRef.current = null;
    setStatus('paused');
  }, []);

  const resumeRide = useCallback(() => {
    const now = Date.now();
    if (pausedAtRef.current !== null) {
      pausedAccumMsRef.current += now - pausedAtRef.current;
      pausedAtRef.current = null;
    }
    lastMovingTickTsRef.current = now;
    setStatus('recording');
  }, []);

  const discardRide = useCallback(() => {
    setStatus('idle');
    setTrackPoints([]);
    setPhotos([]);
    setElapsedSeconds(0);
    setMovingSeconds(0);
    setDistanceMeters(0);
    setMaxSpeedKmh(0);
    setElevationGainM(0);
    setElevationLossM(0);
    setMinAltitudeM(null);
    setMaxAltitudeM(null);
    setCurrentGradePct(0);
    pausedAtRef.current = null;
    pausedAccumMsRef.current = 0;
    movingAccumMsRef.current = 0;
    lastMovingTickTsRef.current = null;
    void toggleWakeLock(false);
    void stopNativeBackgroundWatcher();
  }, [stopNativeBackgroundWatcher, toggleWakeLock]);

  const addGeolocatedPhoto = useCallback(
    async (file: File, caption: string): Promise<RidePhoto> => {
      const lat = gps.lat ?? -34.6037;
      const lng = gps.lng ?? -58.3816;
      const altitudeM = gps.altitudeM ?? 0;
      const rideId = activeRideIdRef.current || `ride_${Date.now()}`;
      const photoId = `photo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const dataUrl = await compressPhotoToDataUrl(file);

      const photo: RidePhoto = {
        id: photoId,
        ownerId: userId || 'local',
        rideId,
        lat,
        lng,
        altitudeM,
        caption: caption.trim().slice(0, 240),
        dataUrl,
        capturedAt: Date.now(),
      };

      setPhotos((prev) => [...prev, photo]);
      return photo;
    },
    [gps.altitudeM, gps.lat, gps.lng, userId]
  );

  const finishAndSaveRide = useCallback(
    async (title: string, regionOverride?: string, weatherSummary = ''): Promise<{ ride: Ride; photos: RidePhoto[] }> => {
      const rideId = activeRideIdRef.current || `ride_${Date.now()}`;
      const endedAt = Date.now();
      const startedAt = startedAtRef.current || endedAt - elapsedSeconds * 1000;
      const stats = computeTrackStats(trackPoints);
      const finalElapsedSec = Math.max(
        elapsedSeconds,
        Math.floor((endedAt - startedAt - pausedAccumMsRef.current) / 1000)
      );
      const finalMovingSec = Math.max(movingSeconds, Math.floor(movingAccumMsRef.current / 1000));
      const effectiveMoving = Math.max(1, finalMovingSec || finalElapsedSec);
      const avgSpeedKmh =
        stats.distanceMeters > 0 ? Number(((stats.distanceMeters / 1000) / (effectiveMoving / 3600)).toFixed(1)) : 0;

      const firstPt = trackPoints[0];
      const detectedRegion =
        regionOverride ||
        (firstPt
          ? detectProvinceFromCoords(firstPt.lat, firstPt.lng)
          : gps.lat !== null && gps.lng !== null
            ? detectProvinceFromCoords(gps.lat, gps.lng)
            : 'Argentina');

      const ride: Ride = {
        id: rideId,
        ownerId: userId || 'local',
        title: title.trim() || `Rodada en ${detectedRegion}`,
        region: detectedRegion,
        startedAt,
        endedAt,
        distanceMeters: stats.distanceMeters,
        elapsedSeconds: finalElapsedSec,
        movingSeconds: finalMovingSec || finalElapsedSec,
        avgSpeedKmh,
        maxSpeedKmh: stats.maxSpeedKmh,
        elevationGainM: stats.elevationGainM,
        elevationLossM: stats.elevationLossM,
        minAltitudeM: stats.minAltitudeM,
        maxAltitudeM: stats.maxAltitudeM,
        photoCount: photos.length,
        weatherSummary: weatherSummary.slice(0, 200),
        trackPoints,
        synced: false,
        createdAtMs: startedAt,
      };

      await saveRideLocal(ride);
      const savedPhotos: RidePhoto[] = [];
      for (const p of photos) {
        const finalized = { ...p, rideId, ownerId: userId || 'local' };
        await savePhotoLocal(finalized);
        savedPhotos.push(finalized);
      }

      setStatus('idle');
      setTrackPoints([]);
      setPhotos([]);
      setElapsedSeconds(0);
      setMovingSeconds(0);
      setDistanceMeters(0);
      setMaxSpeedKmh(0);
      setElevationGainM(0);
      setElevationLossM(0);
      setMinAltitudeM(null);
      setMaxAltitudeM(null);
      setCurrentGradePct(0);
      pausedAtRef.current = null;
      pausedAccumMsRef.current = 0;
      movingAccumMsRef.current = 0;
      lastMovingTickTsRef.current = null;
      void toggleWakeLock(false);
      void stopNativeBackgroundWatcher();

      return { ride, photos: savedPhotos };
    },
    [elapsedSeconds, gps.lat, gps.lng, movingSeconds, photos, stopNativeBackgroundWatcher, toggleWakeLock, trackPoints, userId]
  );

  const avgSpeedKmh =
    distanceMeters > 0 && (movingSeconds > 0 || elapsedSeconds > 0)
      ? Number(((distanceMeters / 1000) / (Math.max(1, movingSeconds || elapsedSeconds) / 3600)).toFixed(1))
      : 0;

  return {
    status,
    gps,
    trackPoints,
    photos,
    elapsedSeconds,
    movingSeconds,
    distanceMeters,
    avgSpeedKmh,
    maxSpeedKmh,
    elevationGainM,
    elevationLossM,
    minAltitudeM,
    maxAltitudeM,
    currentGradePct,
    autoPauseEnabled,
    setAutoPauseEnabled,
    wakeLockActive,
    toggleWakeLock,
    startRide,
    pauseRide,
    resumeRide,
    discardRide,
    addGeolocatedPhoto,
    finishAndSaveRide,
  };
}
