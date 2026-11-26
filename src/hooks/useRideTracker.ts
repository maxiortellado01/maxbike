import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { BackgroundGeolocationPlugin, Location as BgLocation } from '@capacitor-community/background-geolocation';
import { detectProvinceFromCoords } from '../data/argentinaRegions';
import { extractPhotoExif } from '../services/exifParser';
import { computeTrackStats, haversineMeters } from '../services/geoMath';
import { compressPhotoToDataUrl } from '../services/imageUtils';
import {
  clearActiveRideDraft,
  getActiveRideDraft,
  saveActiveRideDraft,
  savePhotoLocal,
  saveRideLocal,
  saveVideoBlobLocal,
} from '../services/offlineDb';
import { evaluateGuideProgress } from '../services/gpxGuide';
import { interpolateTrackAtTime } from '../services/photoMatcher';
import { extractVideoMetadata } from '../services/videoUtils';
import {
  announceHydrationReminder,
  announceKmMilestone,
  announceNutritionReminder,
  announceOffRoute,
  announceTurnCue,
} from '../services/voiceCoach';
import { fetchElevationFallback } from '../services/weatherService';
import type {
  GuideNavigationStatus,
  GuideRoute,
  Ride,
  RidePhoto,
  RideReminderBanner,
  RideTerrainTag,
  TrackPoint,
} from '../types/ride';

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

export interface RideTrackerOptions {
  voiceEnabled?: boolean;
  voiceIntervalKm?: 1 | 2 | 5 | 10;
  hydrationEnabled?: boolean;
  hydrationIntervalMin?: 15 | 20 | 30 | 45;
  nutritionIntervalMin?: 0 | 30 | 45 | 60;
  guideRoute?: GuideRoute | null;
}

export function useRideTracker(
  userId: string | null,
  batterySaverMode = false,
  options?: RideTrackerOptions
) {
  const isNative = Capacitor.isNativePlatform();
  const [status, setStatus] = useState<TrackerStatus>('idle');
  const [autoPauseEnabled, setAutoPauseEnabled] = useState(true);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [isPageVisible, setIsPageVisible] = useState(() =>
    typeof document === 'undefined' ? true : document.visibilityState === 'visible'
  );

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
  const [guideStatus, setGuideStatus] = useState<GuideNavigationStatus | null>(null);
  const [activeReminder, setActiveReminder] = useState<RideReminderBanner | null>(null);

  const activeRideIdRef = useRef<string>('');
  const startedAtRef = useRef<number>(0);
  const pausedAtRef = useRef<number | null>(null);
  const pausedAccumMsRef = useRef<number>(0);
  const movingAccumMsRef = useRef<number>(0);
  const lastMovingTickTsRef = useRef<number | null>(null);

  const statusRef = useRef<TrackerStatus>('idle');
  const autoPauseRef = useRef<boolean>(true);
  const batterySaverRef = useRef<boolean>(batterySaverMode);
  const isVisibleRef = useRef<boolean>(isPageVisible);
  const lastSpeedRef = useRef<number>(0);
  const lastElevationFetchTsRef = useRef<number>(0);
  const cachedFallbackAltRef = useRef<number | null>(null);
  const eleWindowRef = useRef<number[]>([]);
  const wakeLockSentinelRef = useRef<{ release: () => Promise<void> } | null>(null);
  const bgWatcherIdRef = useRef<string | null>(null);
  const pendingVideoFilesRef = useRef<Map<string, File>>(new Map());

  // Authoritative in-memory track & O(1) incremental telemetry refs (avoids UI re-renders while screen is off)
  const trackPointsRef = useRef<TrackPoint[]>([]);
  const photosRef = useRef<RidePhoto[]>([]);
  const latestGpsRef = useRef<LiveGpsState>(gps);
  const distAccumRef = useRef<number>(0);
  const gainAccumRef = useRef<number>(0);
  const lossAccumRef = useRef<number>(0);
  const anchorEleRef = useRef<number | null>(null);
  const minAltRef = useRef<number | null>(null);
  const maxAltRef = useRef<number | null>(null);
  const maxSpdRef = useRef<number>(0);
  const gradeRef = useRef<number>(0);
  const voiceEnabledRef = useRef<boolean>(Boolean(options?.voiceEnabled));
  const voiceIntervalKmRef = useRef<number>(options?.voiceIntervalKm ?? 5);
  const hydrationEnabledRef = useRef<boolean>(Boolean(options?.hydrationEnabled));
  const hydrationIntervalMinRef = useRef<number>(options?.hydrationIntervalMin ?? 20);
  const nutritionIntervalMinRef = useRef<number>(options?.nutritionIntervalMin ?? 45);
  const guideRouteRef = useRef<GuideRoute | null>(options?.guideRoute ?? null);
  const lastAnnouncedMilestoneRef = useRef<number>(0);
  const lastOffRouteVoiceTsRef = useRef<number>(0);
  const lastHydrationStepRef = useRef<number>(0);
  const lastNutritionStepRef = useRef<number>(0);
  const announcedTurnKeysRef = useRef<Set<string>>(new Set());
  const guideStatusRef = useRef<GuideNavigationStatus | null>(null);

  statusRef.current = status;
  autoPauseRef.current = autoPauseEnabled;
  batterySaverRef.current = batterySaverMode;
  isVisibleRef.current = isPageVisible;
  photosRef.current = photos;
  voiceEnabledRef.current = Boolean(options?.voiceEnabled);
  voiceIntervalKmRef.current = options?.voiceIntervalKm ?? 5;
  hydrationEnabledRef.current = Boolean(options?.hydrationEnabled);
  hydrationIntervalMinRef.current = options?.hydrationIntervalMin ?? 20;
  nutritionIntervalMinRef.current = options?.nutritionIntervalMin ?? 45;
  guideRouteRef.current = options?.guideRoute ?? null;

  const persistDraftNow = useCallback(() => {
    const st = statusRef.current;
    if (st !== 'recording' && st !== 'paused') return;
    if (!activeRideIdRef.current) return;
    void saveActiveRideDraft({
      id: 'current',
      rideId: activeRideIdRef.current,
      status: st,
      startedAt: startedAtRef.current,
      pausedAt: pausedAtRef.current,
      pausedAccumMs: pausedAccumMsRef.current,
      movingAccumMs: movingAccumMsRef.current,
      lastMovingTickTs: lastMovingTickTsRef.current,
      trackPoints: trackPointsRef.current,
      photos: photosRef.current,
      autoPauseEnabled: autoPauseRef.current,
      updatedAt: Date.now(),
    });
  }, []);

  const syncUiFromRefs = useCallback(() => {
    setGps(latestGpsRef.current);
    setTrackPoints([...trackPointsRef.current]);
    setDistanceMeters(Math.round(distAccumRef.current));
    setElevationGainM(Math.round(gainAccumRef.current));
    setElevationLossM(Math.round(lossAccumRef.current));
    setMinAltitudeM(minAltRef.current !== null ? Math.round(minAltRef.current) : null);
    setMaxAltitudeM(maxAltRef.current !== null ? Math.round(maxAltRef.current) : null);
    setMaxSpeedKmh(Number(maxSpdRef.current.toFixed(1)));
    setCurrentGradePct(gradeRef.current);
    setMovingSeconds(Math.floor(movingAccumMsRef.current / 1000));
    setGuideStatus(guideStatusRef.current);

    if (statusRef.current === 'recording' && startedAtRef.current > 0) {
      const elapsedMs = Math.max(0, Date.now() - startedAtRef.current - pausedAccumMsRef.current);
      setElapsedSeconds(Math.floor(elapsedMs / 1000));
    }
  }, []);

  // Recompute guide navigation status immediately when a new guide route is loaded or cleared
  useEffect(() => {
    announcedTurnKeysRef.current.clear();
    const g = options?.guideRoute ?? null;
    if (!g) {
      guideStatusRef.current = null;
      setGuideStatus(null);
      return;
    }
    const curr = latestGpsRef.current;
    if (curr.lat !== null && curr.lng !== null) {
      const nav = evaluateGuideProgress(curr.lat, curr.lng, g);
      guideStatusRef.current = nav;
      setGuideStatus(nav);
    }
  }, [options?.guideRoute]);

  // Track screen/tab visibility to suspend heavy UI/map redraws, save draft, & pause idle GPS when hidden
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisibility = () => {
      const visible = document.visibilityState === 'visible';
      isVisibleRef.current = visible;
      setIsPageVisible(visible);
      if (visible) {
        syncUiFromRefs();
      } else {
        persistDraftNow();
      }
    };
    const handlePageHide = () => {
      persistDraftNow();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [persistDraftNow, syncUiFromRefs]);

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
      const saver = batterySaverRef.current;

      let rawEle: number | null = typeof altitude === 'number' && Number.isFinite(altitude) ? altitude : null;
      if (rawEle === null) {
        if (cachedFallbackAltRef.current !== null) {
          rawEle = cachedFallbackAltRef.current;
        }
        // Skip cellular/network elevation lookups in battery-saver mode or while screen is off
        if (!saver && isVisibleRef.current && nowTs - lastElevationFetchTsRef.current > 30_000) {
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

      const rawSensorSpeedKmh =
        typeof speed === 'number' && Number.isFinite(speed) && speed >= 0 ? speed * 3.6 : 0;
      const isPoorAccuracy = typeof accuracy === 'number' && accuracy > 30;
      const rawSpeedKmh =
        rawSensorSpeedKmh <= 95 && !(isPoorAccuracy && rawSensorSpeedKmh > 60)
          ? rawSensorSpeedKmh
          : 0;

      const nextGps: LiveGpsState = {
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
      };
      latestGpsRef.current = nextGps;

      if (isVisibleRef.current) {
        setGps(nextGps);
      }

      lastSpeedRef.current = rawSpeedKmh;

      // Evaluate GPX guide route progress even before pressing Start (and while recording)
      const activeGuide = guideRouteRef.current;
      if (activeGuide && activeGuide.points.length >= 2) {
        const nav = evaluateGuideProgress(latitude, longitude, activeGuide);
        guideStatusRef.current = nav;
        if (isVisibleRef.current) {
          setGuideStatus(nav);
        }
        if (
          statusRef.current === 'recording' &&
          nav.isOffRoute &&
          voiceEnabledRef.current &&
          nowTs - lastOffRouteVoiceTsRef.current > 45_000
        ) {
          lastOffRouteVoiceTsRef.current = nowTs;
          announceOffRoute(nav.offRouteMeters);
        } else if (
          statusRef.current === 'recording' &&
          !nav.isOffRoute &&
          voiceEnabledRef.current &&
          nav.nextTurn
        ) {
          const cue = nav.nextTurn;
          const farKey = `${activeGuide.id}:${cue.cueIndex}:far`;
          const nearKey = `${activeGuide.id}:${cue.cueIndex}:near`;
          if (cue.distanceMeters <= 40 && !announcedTurnKeysRef.current.has(nearKey)) {
            announcedTurnKeysRef.current.add(nearKey);
            announcedTurnKeysRef.current.add(farKey);
            announceTurnCue(cue.instruction, cue.distanceMeters);
          } else if (
            cue.distanceMeters > 45 &&
            cue.distanceMeters <= 140 &&
            !announcedTurnKeysRef.current.has(farKey)
          ) {
            announcedTurnKeysRef.current.add(farKey);
            announceTurnCue(cue.instruction, cue.distanceMeters);
          }
        }
      }

      if (statusRef.current !== 'recording') return;

      // Reject low-accuracy fixes (> 45 m)
      if (typeof accuracy === 'number' && accuracy > 45) return;

      // Update moving time accurately from real GPS timestamps (survives background throttling)
      if (lastMovingTickTsRef.current !== null) {
        const dtMs = Math.max(0, nowTs - lastMovingTickTsRef.current);
        if (dtMs > 0 && dtMs < 120_000 && (!autoPauseRef.current || rawSpeedKmh >= 1.5)) {
          movingAccumMsRef.current += dtMs;
          const movingSecNow = Math.floor(movingAccumMsRef.current / 1000);
          if (isVisibleRef.current) {
            setMovingSeconds(movingSecNow);
          }

          // Hydration & nutrition reminders driven by active pedaling time
          if (hydrationEnabledRef.current && movingSecNow >= 60) {
            const movingMin = Math.floor(movingSecNow / 60);
            const nutInterval = nutritionIntervalMinRef.current;
            const hydInterval = Math.max(10, hydrationIntervalMinRef.current);

            if (nutInterval > 0) {
              const nutStep = Math.floor(movingMin / nutInterval);
              if (nutStep > lastNutritionStepRef.current && nutStep >= 1) {
                lastNutritionStepRef.current = nutStep;
                // Avoid double-triggering hydration at the exact same minute
                lastHydrationStepRef.current = Math.max(
                  lastHydrationStepRef.current,
                  Math.floor(movingMin / hydInterval)
                );
                setActiveReminder({
                  kind: 'nutrition',
                  title: `Hora de comer algo (${movingMin} min pedaleando)`,
                  detail: 'Comé una fruta, barra o gel y tomá agua para sostener la energía.',
                  triggeredAt: nowTs,
                });
                if (voiceEnabledRef.current) {
                  announceNutritionReminder(movingMin);
                }
              }
            }

            const hydStep = Math.floor(movingMin / hydInterval);
            if (hydStep > lastHydrationStepRef.current && hydStep >= 1) {
              lastHydrationStepRef.current = hydStep;
              setActiveReminder({
                kind: 'hydration',
                title: `Recordatorio de hidratación (${movingMin} min)`,
                detail: 'Tomá unos tragos de agua aunque todavía no sientas sed.',
                triggeredAt: nowTs,
              });
              if (voiceEnabledRef.current) {
                announceHydrationReminder(movingMin);
              }
            }
          }
        }
      }
      lastMovingTickTsRef.current = nowTs;

      const prevPoints = trackPointsRef.current;
      const last = prevPoints[prevPoints.length - 1];
      let computedSpeedKmh = rawSpeedKmh;
      const minDistanceFilterM = saver ? 10 : 4.5;

      if (last) {
        const dist = haversineMeters(last.lat, last.lng, latitude, longitude);
        const dtSec = Math.max(0.5, (nowTs - last.ts) / 1000);
        const impliedSpeedKmh = (dist / dtSec) * 3.6;

        // Reject impossible GPS teleport spikes (> 85 km/h or large jumps on low-accuracy fixes)
        if (impliedSpeedKmh > 85 || (typeof accuracy === 'number' && accuracy > 28 && impliedSpeedKmh > 55)) {
          return;
        }
        if (rawSpeedKmh === 0 && dist > 2.5) {
          computedSpeedKmh = Math.min(85, impliedSpeedKmh);
        } else if (dtSec >= 1 && rawSpeedKmh > 50 && impliedSpeedKmh < rawSpeedKmh * 0.45 && dist < 15) {
          // Suppress single-sample Doppler speed spikes when GPS position barely moved
          computedSpeedKmh = impliedSpeedKmh;
        }
        // Ignore stationary micro-drift and filter dense sub-threshold jitter to save battery & memory
        if (dist < minDistanceFilterM && (dtSec < 10 || computedSpeedKmh < 1.5)) {
          return;
        }

        distAccumRef.current += dist;

        // Voice announcement on every N-km milestone
        if (voiceEnabledRef.current) {
          const intervalKm = Math.max(1, voiceIntervalKmRef.current);
          const completedKm = distAccumRef.current / 1000;
          const milestoneStep = Math.floor(completedKm / intervalKm);
          if (milestoneStep > lastAnnouncedMilestoneRef.current && milestoneStep >= 1) {
            lastAnnouncedMilestoneRef.current = milestoneStep;
            const kmReached = milestoneStep * intervalKm;
            const movSec = Math.max(1, Math.floor(movingAccumMsRef.current / 1000));
            const avgKmh = (distAccumRef.current / 1000) / (movSec / 3600);
            announceKmMilestone(kmReached, avgKmh, movSec);
          }
        }

        if (dist >= 15) {
          const grade = ((smoothedEle - last.ele) / dist) * 100;
          gradeRef.current = Number(Math.max(-35, Math.min(35, grade)).toFixed(1));
        }
      }

      // O(1) incremental elevation & min/max stats
      const eleVal = Number(smoothedEle.toFixed(1));
      if (minAltRef.current === null || eleVal < minAltRef.current) minAltRef.current = eleVal;
      if (maxAltRef.current === null || eleVal > maxAltRef.current) maxAltRef.current = eleVal;
      const reliableFix = typeof accuracy !== 'number' || accuracy <= 25;
      const consistentSpeed = !last || last.spd >= 3 || computedSpeedKmh <= 45;
      if (reliableFix && consistentSpeed && computedSpeedKmh <= 85 && computedSpeedKmh > maxSpdRef.current) {
        maxSpdRef.current = computedSpeedKmh;
      }

      if (anchorEleRef.current === null) {
        anchorEleRef.current = eleVal;
      } else {
        const eleDiff = eleVal - anchorEleRef.current;
        if (eleDiff >= 2.0) {
          gainAccumRef.current += eleDiff;
          anchorEleRef.current = eleVal;
        } else if (eleDiff <= -2.0) {
          lossAccumRef.current += Math.abs(eleDiff);
          anchorEleRef.current = eleVal;
        }
      }

      lastSpeedRef.current = computedSpeedKmh;
      const nextPoint: TrackPoint = {
        lat: latitude,
        lng: longitude,
        ele: eleVal,
        ts: nowTs,
        spd: Number(computedSpeedKmh.toFixed(1)),
        acc: typeof accuracy === 'number' ? Math.round(accuracy) : undefined,
      };

      trackPointsRef.current = [...prevPoints, nextPoint];

      // Only push React state & trigger MapLibre/Chart renders while screen is visible
      if (isVisibleRef.current) {
        setTrackPoints(trackPointsRef.current);
        setDistanceMeters(Math.round(distAccumRef.current));
        setElevationGainM(Math.round(gainAccumRef.current));
        setElevationLossM(Math.round(lossAccumRef.current));
        setMinAltitudeM(Math.round(minAltRef.current));
        setMaxAltitudeM(Math.round(maxAltRef.current));
        setMaxSpeedKmh(Number(maxSpdRef.current.toFixed(1)));
        setCurrentGradePct(gradeRef.current);
      }
    },
    [isNative]
  );

  // Foreground browser geolocation watch: automatically pauses when app is hidden & not recording in web mode
  const shouldWatchWebGps =
    (isPageVisible && status !== 'paused') || (status === 'recording' && !isNative);

  useEffect(() => {
    if (!shouldWatchWebGps) return;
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
        maximumAge: batterySaverMode ? 3000 : 1500,
        timeout: 15000,
      }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [batterySaverMode, isNative, processIncomingPosition, shouldWatchWebGps]);

  // Native Android/iOS Background Geolocation Watcher when recording in Capacitor APK
  const startNativeBackgroundWatcher = useCallback(async () => {
    if (!isNative || bgWatcherIdRef.current !== null) return;
    try {
      const id = await BackgroundGeolocation.addWatcher(
        {
          backgroundTitle: 'MaxBike · Odómetro GPS activo',
          backgroundMessage: batterySaverRef.current
            ? 'Modo ahorro de batería activo con pantalla apagada.'
            : 'Registrando kilómetros, ruta y altitud con pantalla bloqueada.',
          requestPermissions: true,
          stale: false,
          distanceFilter: batterySaverRef.current ? 12 : 5,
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

  // Auto-recover an in-progress ride if Android killed/reloaded the WebView while using Camera or another app
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const draft = await getActiveRideDraft();
        if (cancelled || !draft) return;
        if (draft.status !== 'recording' && draft.status !== 'paused') return;
        // Ignore stale drafts older than 36 hours
        if (Date.now() - draft.updatedAt > 36 * 3600_000) {
          await clearActiveRideDraft();
          return;
        }

        activeRideIdRef.current = draft.rideId;
        startedAtRef.current = draft.startedAt;
        pausedAtRef.current = draft.pausedAt;
        pausedAccumMsRef.current = draft.pausedAccumMs;
        movingAccumMsRef.current = draft.movingAccumMs;
        lastMovingTickTsRef.current = draft.status === 'recording' ? Date.now() : null;
        trackPointsRef.current = draft.trackPoints || [];
        photosRef.current = draft.photos || [];

        const stats = computeTrackStats(trackPointsRef.current);
        distAccumRef.current = stats.distanceMeters;
        gainAccumRef.current = stats.elevationGainM;
        lossAccumRef.current = stats.elevationLossM;
        minAltRef.current = trackPointsRef.current.length > 0 ? stats.minAltitudeM : null;
        maxAltRef.current = trackPointsRef.current.length > 0 ? stats.maxAltitudeM : null;
        maxSpdRef.current = stats.maxSpeedKmh;
        anchorEleRef.current =
          trackPointsRef.current.length > 0
            ? trackPointsRef.current[trackPointsRef.current.length - 1].ele
            : null;

        statusRef.current = draft.status;
        setAutoPauseEnabled(draft.autoPauseEnabled);
        setPhotos(draft.photos || []);
        setStatus(draft.status);
        syncUiFromRefs();

        if (draft.status === 'recording') {
          void startNativeBackgroundWatcher();
        }
      } catch {
        // Non-fatal if IndexedDB unavailable
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [startNativeBackgroundWatcher, syncUiFromRefs]);

  // Periodically snapshot active ride draft every 6 seconds while recording
  useEffect(() => {
    if (status !== 'recording') return;
    const timer = setInterval(() => {
      persistDraftNow();
    }, 6000);
    return () => clearInterval(timer);
  }, [persistDraftNow, status]);

  // Wall-clock elapsed timer (only ticks UI while screen is visible; stays exact via Date.now())
  useEffect(() => {
    if (status !== 'recording' || !isPageVisible) return;
    const timer = setInterval(() => {
      const now = Date.now();
      const elapsedMs = Math.max(0, now - startedAtRef.current - pausedAccumMsRef.current);
      setElapsedSeconds(Math.floor(elapsedMs / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [isPageVisible, status]);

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

  const resetTrackRefs = useCallback(() => {
    trackPointsRef.current = [];
    distAccumRef.current = 0;
    gainAccumRef.current = 0;
    lossAccumRef.current = 0;
    anchorEleRef.current = null;
    minAltRef.current = null;
    maxAltRef.current = null;
    maxSpdRef.current = 0;
    gradeRef.current = 0;
    lastAnnouncedMilestoneRef.current = 0;
    lastOffRouteVoiceTsRef.current = 0;
    lastHydrationStepRef.current = 0;
    lastNutritionStepRef.current = 0;
    setActiveReminder(null);
  }, []);

  const dismissReminder = useCallback(() => {
    setActiveReminder(null);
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
    resetTrackRefs();

    setElapsedSeconds(0);
    setMovingSeconds(0);
    setDistanceMeters(0);
    setMaxSpeedKmh(0);
    setElevationGainM(0);
    setElevationLossM(0);
    setCurrentGradePct(0);
    setPhotos([]);

    const currentGps = latestGpsRef.current;
    if (currentGps.lat !== null && currentGps.lng !== null) {
      const initialEle = currentGps.altitudeM ?? 0;
      const reliableStartSpeed =
        currentGps.speedKmh <= 65 && (currentGps.accuracyM === null || currentGps.accuracyM <= 25)
          ? currentGps.speedKmh
          : 0;
      minAltRef.current = initialEle;
      maxAltRef.current = initialEle;
      anchorEleRef.current = initialEle;
      maxSpdRef.current = reliableStartSpeed;
      const firstPt: TrackPoint = {
        lat: currentGps.lat,
        lng: currentGps.lng,
        ele: initialEle,
        ts: now,
        spd: reliableStartSpeed,
        acc: currentGps.accuracyM ?? undefined,
      };
      trackPointsRef.current = [firstPt];
      setMinAltitudeM(initialEle);
      setMaxAltitudeM(initialEle);
      setTrackPoints([firstPt]);
    } else {
      setMinAltitudeM(null);
      setMaxAltitudeM(null);
      setTrackPoints([]);
    }

    statusRef.current = 'recording';
    setStatus('recording');
    if (!batterySaverRef.current) {
      void toggleWakeLock(true);
    }
    void startNativeBackgroundWatcher();
    persistDraftNow();
  }, [persistDraftNow, resetTrackRefs, startNativeBackgroundWatcher, toggleWakeLock]);

  const pauseRide = useCallback(() => {
    pausedAtRef.current = Date.now();
    lastMovingTickTsRef.current = null;
    statusRef.current = 'paused';
    setStatus('paused');
    void stopNativeBackgroundWatcher();
    persistDraftNow();
  }, [persistDraftNow, stopNativeBackgroundWatcher]);

  const resumeRide = useCallback(() => {
    const now = Date.now();
    if (pausedAtRef.current !== null) {
      pausedAccumMsRef.current += now - pausedAtRef.current;
      pausedAtRef.current = null;
    }
    lastMovingTickTsRef.current = now;
    statusRef.current = 'recording';
    setStatus('recording');
    void startNativeBackgroundWatcher();
    persistDraftNow();
  }, [persistDraftNow, startNativeBackgroundWatcher]);

  const discardRide = useCallback(() => {
    statusRef.current = 'idle';
    setStatus('idle');
    resetTrackRefs();
    photosRef.current = [];
    setTrackPoints([]);
    setPhotos([]);
    pendingVideoFilesRef.current.clear();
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
    void clearActiveRideDraft();
    void toggleWakeLock(false);
    void stopNativeBackgroundWatcher();
  }, [resetTrackRefs, stopNativeBackgroundWatcher, toggleWakeLock]);

  const addGeolocatedPhoto = useCallback(
    async (file: File, caption: string): Promise<RidePhoto> => {
      const isVideo = file.type.startsWith('video/');
      const rideId = activeRideIdRef.current || `ride_${Date.now()}`;
      const photoId = `${isVideo ? 'video' : 'photo'}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

      const currentGps = latestGpsRef.current;
      const activeTrack = trackPointsRef.current;
      let lat = currentGps.lat ?? -34.6037;
      let lng = currentGps.lng ?? -58.3816;
      let altitudeM = currentGps.altitudeM ?? 0;
      let capturedAt = Date.now();
      let dataUrl = '';
      let durationSec: number | undefined;

      if (isVideo) {
        const meta = await extractVideoMetadata(file);
        dataUrl = meta.posterDataUrl;
        durationSec = meta.durationSec;
        const isOlderShot = Math.abs(Date.now() - meta.capturedAt) > 25_000;
        if (isOlderShot && activeTrack.length > 0) {
          const matched = interpolateTrackAtTime(activeTrack, meta.capturedAt, 10 * 60_000);
          if (matched) {
            lat = matched.lat;
            lng = matched.lng;
            altitudeM = matched.altitudeM;
            capturedAt = meta.capturedAt;
          }
        }
        pendingVideoFilesRef.current.set(photoId, file);
      } else {
        const exif = await extractPhotoExif(file);
        const isOlderShot = Math.abs(Date.now() - exif.capturedAt) > 25_000;
        if (isOlderShot && activeTrack.length > 0) {
          const matched = interpolateTrackAtTime(activeTrack, exif.capturedAt, 10 * 60_000);
          if (matched) {
            lat = matched.lat;
            lng = matched.lng;
            altitudeM = matched.altitudeM;
            capturedAt = exif.capturedAt;
          } else if (exif.gpsLat !== null && exif.gpsLng !== null) {
            lat = exif.gpsLat;
            lng = exif.gpsLng;
            altitudeM = exif.altitudeM ?? altitudeM;
            capturedAt = exif.capturedAt;
          }
        } else if (exif.gpsLat !== null && exif.gpsLng !== null && currentGps.lat === null) {
          lat = exif.gpsLat;
          lng = exif.gpsLng;
          altitudeM = exif.altitudeM ?? altitudeM;
        }
        dataUrl = await compressPhotoToDataUrl(file);
      }

      const photo: RidePhoto = {
        id: photoId,
        ownerId: userId || 'local',
        rideId,
        lat,
        lng,
        altitudeM,
        caption: caption.trim().slice(0, 240),
        dataUrl,
        capturedAt,
        mediaType: isVideo ? 'video' : 'photo',
        durationSec,
        mimeType: file.type || (isVideo ? 'video/mp4' : 'image/jpeg'),
      };

      if (isVideo) {
        await saveVideoBlobLocal(photoId, rideId, file);
      }

      const nextPhotos = [...photosRef.current, photo];
      photosRef.current = nextPhotos;
      setPhotos(nextPhotos);
      persistDraftNow();
      return photo;
    },
    [persistDraftNow, userId]
  );

  const finishAndSaveRide = useCallback(
    async (
      title: string,
      regionOverride?: string,
      weatherSummary = '',
      extraMeta?: {
        terrainTag?: RideTerrainTag;
        notes?: string;
        bikeId?: string;
        bikeName?: string;
      }
    ): Promise<{ ride: Ride; photos: RidePhoto[] }> => {
      const rideId = activeRideIdRef.current || `ride_${Date.now()}`;
      const endedAt = Date.now();
      const startedAt = startedAtRef.current || endedAt - elapsedSeconds * 1000;
      const finalTrack = trackPointsRef.current;
      const stats = computeTrackStats(finalTrack);
      const finalElapsedSec = Math.max(
        elapsedSeconds,
        Math.floor((endedAt - startedAt - pausedAccumMsRef.current) / 1000)
      );
      const finalMovingSec = Math.max(movingSeconds, Math.floor(movingAccumMsRef.current / 1000));
      const effectiveMoving = Math.max(1, finalMovingSec || finalElapsedSec);
      const avgSpeedKmh =
        stats.distanceMeters > 0 ? Number(((stats.distanceMeters / 1000) / (effectiveMoving / 3600)).toFixed(1)) : 0;

      const firstPt = finalTrack[0];
      const currentGps = latestGpsRef.current;
      const detectedRegion =
        regionOverride ||
        (firstPt
          ? detectProvinceFromCoords(firstPt.lat, firstPt.lng)
          : currentGps.lat !== null && currentGps.lng !== null
            ? detectProvinceFromCoords(currentGps.lat, currentGps.lng)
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
        terrainTag: extraMeta?.terrainTag,
        notes: extraMeta?.notes?.trim() ? extraMeta.notes.trim().slice(0, 500) : undefined,
        bikeId: extraMeta?.bikeId?.trim() ? extraMeta.bikeId.trim().slice(0, 64) : undefined,
        bikeName: extraMeta?.bikeName?.trim() ? extraMeta.bikeName.trim().slice(0, 50) : undefined,
        trackPoints: finalTrack,
        synced: false,
        createdAtMs: startedAt,
      };

      await saveRideLocal(ride);
      const savedPhotos: RidePhoto[] = [];
      for (const p of photos) {
        const finalized = { ...p, rideId, ownerId: userId || 'local' };
        await savePhotoLocal(finalized);
        const videoFile = pendingVideoFilesRef.current.get(p.id);
        if (videoFile) {
          await saveVideoBlobLocal(p.id, rideId, videoFile);
        }
        savedPhotos.push(finalized);
      }
      pendingVideoFilesRef.current.clear();

      statusRef.current = 'idle';
      setStatus('idle');
      resetTrackRefs();
      photosRef.current = [];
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
      void clearActiveRideDraft();
      void toggleWakeLock(false);
      void stopNativeBackgroundWatcher();

      return { ride, photos: savedPhotos };
    },
    [elapsedSeconds, movingSeconds, photos, resetTrackRefs, stopNativeBackgroundWatcher, toggleWakeLock, userId]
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
    guideStatus,
    activeReminder,
    dismissReminder,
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
