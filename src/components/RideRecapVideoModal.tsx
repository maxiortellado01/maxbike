import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import * as maplibregl from 'maplibre-gl';
import {
  Download,
  Film,
  HardDriveUpload,
  Music,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { uploadRecapVideoToDrive } from '../services/driveBackup';
import {
  buildColoredTrackGeoJson,
  estimateCyclingCalories,
  formatDistanceKm,
  formatDuration,
} from '../services/geoMath';
import { saveBlobToDevice, shareBlobOrSave } from '../services/nativeMediaExport';
import {
  decodeCustomAudioFile,
  MUSIC_PRESETS,
  RecapAudioSession,
  type MusicPresetId,
} from '../services/recapAudioEngine';
import { renderRecapCompositeFrame } from '../services/recapCanvasRenderer';
import {
  buildRecapTimeline,
  evaluateRecapFrame,
  type RecapAspectRatio,
  type RecapDurationPreset,
} from '../services/recapTimeline';
import {
  buildVectorMapStyle,
  ensurePMTilesProtocol,
  mountOfflineVectorArchive,
} from '../services/vectorMapService';
import type { MapLayerStyle, Ride, RidePhoto, TrackColorMode } from '../types/ride';

interface RideRecapVideoModalProps {
  ride: Ride;
  photos: RidePhoto[];
  offlineOnlyMode: boolean;
  driveToken: string | null;
  riderWeightKg?: number;
  bikeWeightKg?: number;
  initialTrackColorMode?: TrackColorMode;
  onNotify: (msg: string) => void;
  onClose: () => void;
}

type RecapMapTheme = 'satellite' | 'topo' | 'dark' | 'light';

const RECAP_GHOST_SRC = 'recap-ghost-route-src';
const RECAP_ACTIVE_SRC = 'recap-active-route-src';
const RECAP_CYCLIST_SRC = 'recap-cyclist-src';
const RECAP_PHOTOS_SRC = 'recap-photos-src';
const RECAP_DEM_SRC = 'recap-terrain-dem';

const TERRARIUM_DEM_SOURCE: maplibregl.RasterDEMSourceSpecification = {
  type: 'raster-dem',
  tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
  encoding: 'terrarium',
  tileSize: 256,
  maxzoom: 15,
};

function buildReliveSatellite3DStyle(): maplibregl.StyleSpecification {
  return {
    version: 8,
    sources: {
      'esri-satellite': {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        maxzoom: 18,
      },
      'esri-labels': {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        maxzoom: 16,
      },
      [RECAP_DEM_SRC]: TERRARIUM_DEM_SOURCE,
    },
    terrain: {
      source: RECAP_DEM_SRC,
      exaggeration: 1.55,
    },
    sky: {
      'sky-color': '#1D4ED8',
      'sky-horizon-blend': 0.55,
      'horizon-color': '#DBEAFE',
      'horizon-fog-blend': 0.45,
      'fog-color': '#CBD5E1',
      'fog-ground-blend': 0.18,
    },
    layers: [
      {
        id: 'satellite-base',
        type: 'raster',
        source: 'esri-satellite',
        paint: {
          'raster-saturation': 0.12,
          'raster-contrast': 0.08,
        },
      },
      {
        id: 'satellite-hillshade',
        type: 'hillshade',
        source: RECAP_DEM_SRC,
        paint: {
          'hillshade-exaggeration': 0.32,
          'hillshade-shadow-color': '#090E17',
          'hillshade-highlight-color': '#FFF7ED',
        },
      },
      {
        id: 'satellite-place-labels',
        type: 'raster',
        source: 'esri-labels',
        paint: {
          'raster-opacity': 0.85,
        },
      },
    ],
  };
}

function pickSupportedRecorderMime(): { mimeType: string; ext: 'mp4' | 'webm' } {
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: '', ext: 'webm' };
  }
  const candidates: Array<{ mimeType: string; ext: 'mp4' | 'webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: '', ext: 'webm' };
}

function emptyFC(): GeoJSON.FeatureCollection {
  return { type: 'FeatureCollection', features: [] };
}

export const RideRecapVideoModal: React.FC<RideRecapVideoModalProps> = ({
  ride,
  photos,
  offlineOnlyMode,
  driveToken,
  riderWeightKg = 75,
  bikeWeightKg = 11,
  initialTrackColorMode = 'solid',
  onNotify,
  onClose,
}) => {
  const isOnline = useOnlineStatus();
  const satelliteUnavailable = offlineOnlyMode || !isOnline;

  const [aspect, setAspect] = useState<RecapAspectRatio>('9:16');
  const [mapTheme, setMapTheme] = useState<RecapMapTheme>(() =>
    satelliteUnavailable ? 'topo' : 'satellite'
  );

  useEffect(() => {
    if (satelliteUnavailable && mapTheme === 'satellite') {
      setMapTheme('topo');
    }
  }, [mapTheme, satelliteUnavailable]);
  const [trackColorMode, setTrackColorMode] = useState<TrackColorMode>(initialTrackColorMode);
  const [durationPreset, setDurationPreset] = useState<RecapDurationPreset>('normal');
  const [musicPreset, setMusicPreset] = useState<MusicPresetId>('ruta-libre');
  const [customAudioName, setCustomAudioName] = useState<string | null>(null);
  const [customAudioBuffer, setCustomAudioBuffer] = useState<AudioBuffer | null>(null);
  const [loadingCustomAudio, setLoadingCustomAudio] = useState(false);

  const caloriesKcal = useMemo(
    () =>
      estimateCyclingCalories(
        ride.distanceMeters,
        ride.movingSeconds,
        ride.elevationGainM,
        riderWeightKg,
        bikeWeightKg
      ),
    [bikeWeightKg, ride.distanceMeters, ride.elevationGainM, ride.movingSeconds, riderWeightKg]
  );

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);
  const [mapReady, setMapReady] = useState(false);
  const [hasLiveMap, setHasLiveMap] = useState(false);

  const [isRecording, setIsRecording] = useState(false);
  const [recordProgressPct, setRecordProgressPct] = useState(0);
  const [exportedVideo, setExportedVideo] = useState<{
    blob: Blob;
    url: string;
    fileName: string;
    mimeType: string;
    savedFolder?: string;
  } | null>(null);
  const [savingGallery, setSavingGallery] = useState(false);
  const [uploadingDrive, setUploadingDrive] = useState(false);

  const videoWidth = aspect === '9:16' ? 720 : 1280;
  const videoHeight = aspect === '9:16' ? 1280 : 720;

  const plan = useMemo(
    () => buildRecapTimeline(ride, photos, aspect, durationPreset),
    [aspect, durationPreset, photos, ride]
  );

  const hiddenMapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const styleReadyRef = useRef(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioSessionRef = useRef<RecapAudioSession | null>(null);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);
  const loadedImagesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const rafRef = useRef<number | null>(null);
  const currentSecRef = useRef(0);
  const isPlayingRef = useRef(false);
  const isRecordingRef = useRef(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const hasLiveMapRef = useRef(false);
  const lastUiTickRef = useRef(0);

  hasLiveMapRef.current = hasLiveMap;
  isPlayingRef.current = isPlaying;
  isRecordingRef.current = isRecording;

  // Revoke generated blob URL on unmount or replacement
  useEffect(() => {
    return () => {
      if (exportedVideo?.url) {
        URL.revokeObjectURL(exportedVideo.url);
      }
    };
  }, [exportedVideo]);

  // Preload all ride photo/video thumbnails into HTMLImageElement cache
  useEffect(() => {
    const cache = new Map<string, HTMLImageElement>();
    for (const p of photos) {
      if (!p.dataUrl) continue;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = p.dataUrl;
      cache.set(p.id, img);
    }
    loadedImagesRef.current = cache;
  }, [photos]);

  // Stop audio and animation cleanly on unmount
  useEffect(() => {
    audioSessionRef.current = new RecapAudioSession();
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // Ignore stop race
        }
      }
      audioSessionRef.current?.stop();
    };
  }, []);

  const syncMapSourcesForFrame = useCallback(
    (map: maplibregl.Map, tSec: number) => {
      const frame = evaluateRecapFrame(plan, ride, tSec);

      // Update camera instantly for deterministic 30fps compositing
      map.jumpTo({
        center: frame.cameraCenter,
        zoom: frame.cameraZoom,
        pitch: frame.cameraPitch,
        bearing: frame.cameraBearing,
      });

      if (styleReadyRef.current) {
        // Active route points up to current interpolated point
        const maxIdx = Math.min(plan.points.length - 1, frame.currentTrackIndex);
        const activePts = plan.points.slice(0, maxIdx + 1);
        activePts.push(frame.currentPoint);

        const activeSrc = map.getSource(RECAP_ACTIVE_SRC) as maplibregl.GeoJSONSource | undefined;
        if (activeSrc) {
          const colored = buildColoredTrackGeoJson(
            activePts,
            trackColorMode,
            '#EA580C'
          ) as unknown as GeoJSON.FeatureCollection;
          activeSrc.setData(colored);
        }

        const cyclistSrc = map.getSource(RECAP_CYCLIST_SRC) as maplibregl.GeoJSONSource | undefined;
        if (cyclistSrc) {
          cyclistSrc.setData({
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                properties: {},
                geometry: {
                  type: 'Point',
                  coordinates: [frame.currentPoint.lng, frame.currentPoint.lat],
                },
              },
            ],
          });
        }
      }

      return frame;
    },
    [plan, ride, trackColorMode]
  );

  const drawFrameAt = useCallback(
    (tSec: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const map = mapRef.current;
      const frame = map
        ? syncMapSourcesForFrame(map, tSec)
        : evaluateRecapFrame(plan, ride, tSec);

      let projectedPhotoPoint: { x: number; y: number } | null = null;
      if (frame.activePhoto && map && hasLiveMapRef.current) {
        const pt = map.project([frame.activePhoto.cue.photo.lng, frame.activePhoto.cue.photo.lat]);
        if (pt.x >= 0 && pt.x <= videoWidth && pt.y >= 0 && pt.y <= videoHeight) {
          projectedPhotoPoint = { x: pt.x, y: pt.y };
        }
      }

      renderRecapCompositeFrame({
        ctx,
        width: videoWidth,
        height: videoHeight,
        mapCanvas: map ? map.getCanvas() : null,
        hasLiveMap: hasLiveMapRef.current,
        ride,
        plan,
        frame,
        loadedImages: loadedImagesRef.current,
        projectedPhotoPoint,
        caloriesKcal,
      });
    },
    [caloriesKcal, plan, ride, syncMapSourcesForFrame, videoHeight, videoWidth]
  );

  // Initialize hidden 3D MapLibre GL renderer whenever aspect or map theme changes
  useEffect(() => {
    const container = hiddenMapContainerRef.current;
    if (!container) return;

    let cancelled = false;
    setMapReady(false);
    styleReadyRef.current = false;
    ensurePMTilesProtocol();

    const map = new maplibregl.Map({
      container,
      style: { version: 8, sources: {}, layers: [] },
      center: plan.overviewCenter,
      zoom: plan.overviewZoom,
      pitch: 46,
      maxPitch: 75,
      bearing: 0,
      interactive: false,
      attributionControl: false,
      pixelRatio: 1,
      fadeDuration: 0,
      canvasContextAttributes: {
        antialias: true,
        preserveDrawingBuffer: true,
      },
    });
    mapRef.current = map;

    const addRouteLayers = () => {
      if (cancelled) return;
      styleReadyRef.current = true;

      const fullCoords = plan.points.map((p) => [p.lng, p.lat]);
      if (!map.getSource(RECAP_GHOST_SRC)) {
        map.addSource(RECAP_GHOST_SRC, {
          type: 'geojson',
          data:
            fullCoords.length >= 2
              ? {
                  type: 'FeatureCollection',
                  features: [
                    {
                      type: 'Feature',
                      properties: {},
                      geometry: { type: 'LineString', coordinates: fullCoords },
                    },
                  ],
                }
              : emptyFC(),
        });
        map.addLayer({
          id: 'recap-ghost-route-line',
          type: 'line',
          source: RECAP_GHOST_SRC,
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color':
              mapTheme === 'satellite' ? '#F8FAFC' : mapTheme === 'light' ? '#475569' : '#94A3B8',
            'line-width': 4,
            'line-opacity': mapTheme === 'satellite' ? 0.55 : 0.35,
          },
        });
      }

      if (!map.getSource(RECAP_ACTIVE_SRC)) {
        map.addSource(RECAP_ACTIVE_SRC, { type: 'geojson', data: emptyFC() });
        map.addLayer({
          id: 'recap-active-route-glow',
          type: 'line',
          source: RECAP_ACTIVE_SRC,
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#FB923C',
            'line-width': 13,
            'line-opacity': 0.32,
            'line-blur': 4,
          },
        });
        map.addLayer({
          id: 'recap-active-route-casing',
          type: 'line',
          source: RECAP_ACTIVE_SRC,
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#FFFFFF',
            'line-width': 8,
            'line-opacity': 0.9,
          },
        });
        map.addLayer({
          id: 'recap-active-route-core',
          type: 'line',
          source: RECAP_ACTIVE_SRC,
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': ['coalesce', ['get', 'color'], '#EA580C'],
            'line-width': 5,
            'line-opacity': 1,
          },
        });
      }

      if (!map.getSource(RECAP_PHOTOS_SRC)) {
        map.addSource(RECAP_PHOTOS_SRC, {
          type: 'geojson',
          data: {
            type: 'FeatureCollection',
            features: plan.photoCues.map((c) => ({
              type: 'Feature',
              properties: {},
              geometry: { type: 'Point', coordinates: [c.photo.lng, c.photo.lat] },
            })),
          },
        });
        map.addLayer({
          id: 'recap-photos-dots',
          type: 'circle',
          source: RECAP_PHOTOS_SRC,
          paint: {
            'circle-radius': 6,
            'circle-color': '#F97316',
            'circle-stroke-color': '#FFFFFF',
            'circle-stroke-width': 2.5,
          },
        });
      }

      if (!map.getSource(RECAP_CYCLIST_SRC)) {
        map.addSource(RECAP_CYCLIST_SRC, { type: 'geojson', data: emptyFC() });
        map.addLayer({
          id: 'recap-cyclist-halo',
          type: 'circle',
          source: RECAP_CYCLIST_SRC,
          paint: {
            'circle-radius': 16,
            'circle-color': '#38BDF8',
            'circle-opacity': 0.28,
          },
        });
        map.addLayer({
          id: 'recap-cyclist-dot',
          type: 'circle',
          source: RECAP_CYCLIST_SRC,
          paint: {
            'circle-radius': 9,
            'circle-color': '#0284C7',
            'circle-stroke-color': '#FFFFFF',
            'circle-stroke-width': 3.5,
          },
        });
      }

      // Add real 3D relief & atmospheric sky on vector modes too whenever online
      const canUseOnlineDem =
        !offlineOnlyMode && (typeof navigator === 'undefined' || navigator.onLine);
      if (mapTheme !== 'satellite' && canUseOnlineDem) {
        try {
          if (!map.getSource(RECAP_DEM_SRC)) {
            map.addSource(RECAP_DEM_SRC, TERRARIUM_DEM_SOURCE);
          }
          map.setTerrain({ source: RECAP_DEM_SRC, exaggeration: 1.45 });
          map.setSky(
            mapTheme === 'dark'
              ? {
                  'sky-color': '#090E17',
                  'sky-horizon-blend': 0.5,
                  'horizon-color': '#1E3A5F',
                  'horizon-fog-blend': 0.4,
                  'fog-color': '#0F172A',
                  'fog-ground-blend': 0.2,
                }
              : {
                  'sky-color': '#2563EB',
                  'sky-horizon-blend': 0.55,
                  'horizon-color': '#DBEAFE',
                  'horizon-fog-blend': 0.4,
                  'fog-color': '#E2E8F0',
                  'fog-ground-blend': 0.2,
                }
          );
        } catch {
          // Ignore non-fatal terrain setup errors on older GPUs
        }
      }

      drawFrameAt(currentSecRef.current);
      setMapReady(true);
    };

    map.on('style.load', addRouteLayers);
    map.on('render', () => {
      if (!isPlayingRef.current && !isRecordingRef.current && styleReadyRef.current) {
        drawFrameAt(currentSecRef.current);
      }
    });

    void (async () => {
      const canUseOnlineSatellite =
        mapTheme === 'satellite' &&
        !offlineOnlyMode &&
        (typeof navigator === 'undefined' || navigator.onLine);

      if (canUseOnlineSatellite) {
        setHasLiveMap(true);
        hasLiveMapRef.current = true;
        map.setStyle(buildReliveSatellite3DStyle());
        return;
      }

      const hasOfflineArchive = await mountOfflineVectorArchive();
      if (cancelled) return;
      const layerStyle: MapLayerStyle = mapTheme === 'topo' ? 'topo' : 'standard';
      const { style, mode } = await buildVectorMapStyle({
        isDark: mapTheme === 'dark',
        layerStyle,
        useOfflinePMTiles: hasOfflineArchive,
        offlineOnly: offlineOnlyMode,
        poiFilter: 'all',
      });
      if (cancelled) return;

      const live = mode !== 'no-map-offline';
      setHasLiveMap(live);
      hasLiveMapRef.current = live;

      if (live) {
        map.setStyle(style);
      } else {
        setMapReady(true);
        drawFrameAt(currentSecRef.current);
      }
    })();

    return () => {
      cancelled = true;
      map.off('style.load', addRouteLayers);
      map.remove();
      mapRef.current = null;
      styleReadyRef.current = false;
    };
  }, [aspect, drawFrameAt, mapTheme, offlineOnlyMode, plan]);

  const stopPlayback = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    audioSessionRef.current?.stop();
    setIsPlaying(false);
    isPlayingRef.current = false;
  }, []);

  const startPlayback = useCallback(
    (fromSec?: number) => {
      if (isRecordingRef.current) return;
      stopPlayback();

      const startAt =
        fromSec !== undefined
          ? fromSec
          : currentSecRef.current >= plan.totalDurationSec - 0.1
            ? 0
            : currentSecRef.current;

      currentSecRef.current = startAt;
      setCurrentSec(startAt);
      setIsPlaying(true);
      isPlayingRef.current = true;

      const remainingSec = Math.max(0.5, plan.totalDurationSec - startAt);
      audioSessionRef.current?.start({
        preset: musicPreset,
        customBuffer: customAudioBuffer,
        totalDurationSec: remainingSec,
        muted: isMuted,
        captureStream: false,
      });

      const wallStart = performance.now();
      const tick = (now: number) => {
        if (!isPlayingRef.current) return;
        const elapsed = (now - wallStart) / 1000;
        const nextSec = Math.min(plan.totalDurationSec, startAt + elapsed);
        currentSecRef.current = nextSec;
        drawFrameAt(nextSec);

        if (now - lastUiTickRef.current > 80 || nextSec >= plan.totalDurationSec) {
          lastUiTickRef.current = now;
          setCurrentSec(nextSec);
        }

        if (nextSec >= plan.totalDurationSec) {
          stopPlayback();
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [customAudioBuffer, drawFrameAt, isMuted, musicPreset, plan.totalDurationSec, stopPlayback]
  );

  // Re-draw static preview frame when duration preset changes while paused
  useEffect(() => {
    if (!isPlayingRef.current && !isRecordingRef.current) {
      currentSecRef.current = Math.min(currentSecRef.current, plan.totalDurationSec);
      setCurrentSec(currentSecRef.current);
      drawFrameAt(currentSecRef.current);
    }
  }, [drawFrameAt, plan.totalDurationSec]);

  const handleScrub = (nextVal: number) => {
    if (isRecording) return;
    const clamped = Math.max(0, Math.min(plan.totalDurationSec, nextVal));
    currentSecRef.current = clamped;
    setCurrentSec(clamped);
    drawFrameAt(clamped);
    if (isPlaying) {
      startPlayback(clamped);
    }
  };

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    audioSessionRef.current?.setMuted(next);
  };

  const handlePickCustomMusic = async (file: File) => {
    setLoadingCustomAudio(true);
    try {
      const buf = await decodeCustomAudioFile(file);
      setCustomAudioBuffer(buf);
      setCustomAudioName(file.name);
      setMusicPreset('custom');
      onNotify(`Música cargada: ${file.name}`);
    } catch {
      onNotify('No se pudo leer ese archivo de audio. Probá con un MP3, M4A o WAV.');
    } finally {
      setLoadingCustomAudio(false);
    }
  };

  const handleCancelRecording = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // Ignore
      }
    }
    audioSessionRef.current?.stop();
    isRecordingRef.current = false;
    setIsRecording(false);
    setRecordProgressPct(0);
  };

  const handleGenerateVideoFile = async () => {
    const canvas = canvasRef.current;
    if (!canvas || isRecording) return;

    if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
      onNotify('Tu navegador no permite grabar video directamente. Podés ver la vista previa en vivo.');
      return;
    }

    stopPlayback();
    setExportedVideo(null);
    setIsRecording(true);
    isRecordingRef.current = true;
    setRecordProgressPct(0);
    currentSecRef.current = 0;
    setCurrentSec(0);

    // Draw frame 0 first so map & canvas have initial pixels ready
    drawFrameAt(0);
    await new Promise((r) => setTimeout(r, 180));
    if (!isRecordingRef.current) return;

    const { mimeType, ext } = pickSupportedRecorderMime();
    const videoStream = canvas.captureStream(30);
    const audioStream = audioSessionRef.current?.start({
      preset: musicPreset,
      customBuffer: customAudioBuffer,
      totalDurationSec: plan.totalDurationSec,
      muted: isMuted,
      captureStream: true,
    });

    const combinedTracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
    if (audioStream) {
      combinedTracks.push(...audioStream.getAudioTracks());
    }
    const combinedStream = new MediaStream(combinedTracks);

    const chunks: BlobPart[] = [];
    let recorder: MediaRecorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(combinedStream, {
            mimeType,
            videoBitsPerSecond: aspect === '9:16' ? 4_500_000 : 5_000_000,
          })
        : new MediaRecorder(combinedStream);
    } catch {
      recorder = new MediaRecorder(combinedStream);
    }
    recorderRef.current = recorder;

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunks.push(ev.data);
      }
    };

    const stoppedPromise = new Promise<Blob>((resolve) => {
      recorder.onstop = () => {
        const finalMime = recorder.mimeType || mimeType || 'video/webm';
        resolve(new Blob(chunks, { type: finalMime }));
      };
    });

    recorder.start(250);

    const wallStart = performance.now();
    const runRecordLoop = (now: number) => {
      if (!isRecordingRef.current) return;
      const elapsed = (now - wallStart) / 1000;
      const clamped = Math.min(plan.totalDurationSec, elapsed);
      currentSecRef.current = clamped;
      drawFrameAt(clamped);

      const pct = Math.min(100, Math.round((clamped / plan.totalDurationSec) * 100));
      if (now - lastUiTickRef.current > 100 || pct === 100) {
        lastUiTickRef.current = now;
        setCurrentSec(clamped);
        setRecordProgressPct(pct);
      }

      if (clamped >= plan.totalDurationSec) {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
        return;
      }
      rafRef.current = requestAnimationFrame(runRecordLoop);
    };
    rafRef.current = requestAnimationFrame(runRecordLoop);

    const blob = await stoppedPromise;
    audioSessionRef.current?.stop();
    videoStream.getTracks().forEach((t) => t.stop());

    const wasCancelled = !isRecordingRef.current;
    isRecordingRef.current = false;
    setIsRecording(false);

    if (wasCancelled || blob.size < 1024) {
      return;
    }

    const actualExt = blob.type.includes('mp4') ? 'mp4' : ext;
    const slug =
      ride.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 36) || 'recorrido';
    const fileName = `maxbike-${slug}.${actualExt}`;
    const url = URL.createObjectURL(blob);
    const finalMime = blob.type || `video/${actualExt}`;

    let savedFolder: string | undefined;
    if (Capacitor.isNativePlatform()) {
      try {
        const saved = await saveBlobToDevice(blob, fileName, finalMime);
        savedFolder = saved.folder;
      } catch {
        // User can retry via the "Guardar en galería" button below
      }
    }

    setExportedVideo({
      blob,
      url,
      fileName,
      mimeType: finalMime,
      savedFolder,
    });

    if (savedFolder) {
      onNotify(`Video guardado en ${savedFolder}/${fileName}. Ya podés verlo en tu galería o compartirlo.`);
    } else {
      onNotify('Video resumen generado. Ya podés guardarlo o compartirlo.');
    }
  };

  const handleDownloadExported = async () => {
    if (!exportedVideo || savingGallery) return;
    setSavingGallery(true);
    try {
      const saved = await saveBlobToDevice(
        exportedVideo.blob,
        exportedVideo.fileName,
        exportedVideo.mimeType
      );
      setExportedVideo((prev) => (prev ? { ...prev, savedFolder: saved.folder } : prev));
      onNotify(
        saved.native
          ? `Video guardado en ${saved.folder}/${saved.fileName} (visible en tu galería / Archivos).`
          : `Video descargado: ${saved.fileName}`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo guardar el video en el celular.');
    } finally {
      setSavingGallery(false);
    }
  };

  const handleShareExported = async () => {
    if (!exportedVideo) return;
    try {
      const res = await shareBlobOrSave(
        exportedVideo.blob,
        exportedVideo.fileName,
        exportedVideo.mimeType,
        {
          title: `MaxBike · ${ride.title}`,
          text: `Mirá mi recorrido en bicicleta: ${formatDistanceKm(ride.distanceMeters)} km (${ride.region})`,
        }
      );
      if (res.action === 'saved') {
        onNotify(`Video descargado: ${exportedVideo.fileName}`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo compartir el video.');
    }
  };

  const handleUploadExportedToDrive = async () => {
    if (!exportedVideo || !driveToken || uploadingDrive) return;
    setUploadingDrive(true);
    try {
      const res = await uploadRecapVideoToDrive(
        driveToken,
        ride,
        exportedVideo.blob,
        exportedVideo.fileName
      );
      onNotify(`Video guardado en Google Drive: MaxBike/${res.folderName}/${exportedVideo.fileName}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo subir el video a Google Drive.');
    } finally {
      setUploadingDrive(false);
    }
  };

  const isNativeAndroid = Capacitor.isNativePlatform();
  const canNativeShare =
    isNativeAndroid || (typeof navigator !== 'undefined' && typeof navigator.share === 'function');

  return (
    <>
      {/* Hidden offscreen 3D MapLibre surface kept outside the modal flex layout so .maplibregl-map (position: relative) never squeezes the modal */}
      <div
        ref={hiddenMapContainerRef}
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: '-9999px',
          top: '-9999px',
          width: `${videoWidth}px`,
          height: `${videoHeight}px`,
          pointerEvents: 'none',
          opacity: 0,
        }}
      />

      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-2 sm:p-4 overflow-y-auto"
        onClick={() => {
          if (!isRecording) {
            stopPlayback();
            onClose();
          }
        }}
      >
        <div
          className="w-full max-w-5xl max-h-[94vh] overflow-y-auto overflow-x-hidden rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] text-slate-900 dark:text-slate-100 shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
        {/* Header Bar */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B111E]/95 backdrop-blur-md">
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-extrabold tracking-tight text-slate-900 dark:text-white truncate">
              Video resumen 3D · {ride.title}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {formatDistanceKm(ride.distanceMeters)} km · +{ride.elevationGainM} m · {photos.length} foto(s) · {Math.round(plan.totalDurationSec)} s
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              handleCancelRecording();
              stopPlayback();
              onClose();
            }}
            aria-label="Cerrar estudio de video"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body: 2-column Desktop / Stacked Mobile */}
        <div className="p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Video Canvas Preview + Timeline Controls */}
          <div className="lg:col-span-7 flex flex-col items-center gap-3.5">
            <div
              className={`relative w-full rounded-2xl overflow-hidden bg-[#090E17] border border-slate-800 shadow-xl flex items-center justify-center ${
                aspect === '9:16' ? 'max-w-[330px] sm:max-w-[360px] aspect-[9/16]' : 'aspect-video'
              }`}
            >
              <canvas
                ref={canvasRef}
                width={videoWidth}
                height={videoHeight}
                className="w-full h-full object-contain block"
              />

              {!mapReady && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#090E17]/80 text-white gap-2 px-4 text-center">
                  <Film className="w-7 h-7 text-sky-400 animate-pulse" />
                  <p className="text-xs font-semibold">Preparando mapa 3D del recorrido...</p>
                </div>
              )}

              {isRecording && (
                <div className="absolute top-3 inset-x-3 rounded-xl bg-slate-950/85 border border-orange-500/50 px-3 py-2 flex items-center justify-between text-xs text-white">
                  <span className="font-semibold text-orange-300">Grabando video...</span>
                  <span className="font-mono tabular-nums font-bold">{recordProgressPct}%</span>
                </div>
              )}
            </div>

            {/* Scrubber & Transport Bar */}
            <div className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 p-3.5 space-y-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={!mapReady || isRecording}
                  onClick={() => (isPlaying ? stopPlayback() : startPlayback())}
                  aria-label={isPlaying ? 'Pausar vista previa' : 'Reproducir vista previa'}
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-sky-600 hover:bg-sky-700 text-white flex items-center justify-center disabled:opacity-40 shrink-0"
                >
                  {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
                </button>

                <button
                  type="button"
                  disabled={!mapReady || isRecording}
                  onClick={() => startPlayback(0)}
                  aria-label="Reiniciar video"
                  className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center disabled:opacity-40 shrink-0"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>

                <div className="flex-1 min-w-0 space-y-1">
                  <input
                    type="range"
                    min={0}
                    max={plan.totalDurationSec}
                    step={0.05}
                    value={currentSec}
                    disabled={isRecording}
                    onChange={(e) => handleScrub(Number(e.target.value))}
                    aria-label="Línea de tiempo del video"
                    className="w-full accent-orange-500 cursor-pointer"
                  />
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    <span>{formatDuration(Math.floor(currentSec)).slice(3)}</span>
                    <span>
                      {plan.photoCues.length > 0
                        ? `${plan.photoCues.length} foto(s) en ruta`
                        : 'Recorrido completo'}
                    </span>
                    <span>{formatDuration(Math.ceil(plan.totalDurationSec)).slice(3)}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={isMuted ? 'Activar sonido' : 'Silenciar sonido'}
                  className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center shrink-0"
                >
                  {isMuted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-sky-500" />}
                </button>
              </div>
            </div>
          </div>

          {/* Right: Customization & Export Panel */}
          <div className="lg:col-span-5 space-y-5">
            {/* Aspect Ratio */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">Formato del video</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isRecording}
                  onClick={() => {
                    stopPlayback();
                    setExportedVideo(null);
                    setAspect('9:16');
                  }}
                  className={`min-h-[44px] min-w-0 px-2.5 py-2 rounded-xl border text-xs font-semibold text-center leading-tight transition-colors ${
                    aspect === '9:16'
                      ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Vertical 9:16 (Estados)
                </button>
                <button
                  type="button"
                  disabled={isRecording}
                  onClick={() => {
                    stopPlayback();
                    setExportedVideo(null);
                    setAspect('16:9');
                  }}
                  className={`min-h-[44px] min-w-0 px-2.5 py-2 rounded-xl border text-xs font-semibold text-center leading-tight transition-colors ${
                    aspect === '16:9'
                      ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Horizontal 16:9
                </button>
              </div>
            </div>

            {/* Map Style */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">Mapa 3D del territorio</p>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'satellite', label: 'Satélite 3D (Relive)' },
                    { id: 'topo', label: 'Topo / Relieve 3D' },
                    { id: 'dark', label: 'Oscuro 3D' },
                    { id: 'light', label: 'Claro 3D' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isRecording || (opt.id === 'satellite' && satelliteUnavailable)}
                    onClick={() => {
                      stopPlayback();
                      setExportedVideo(null);
                      setMapTheme(opt.id);
                    }}
                    className={`min-h-[42px] min-w-0 px-2.5 py-2 rounded-xl border text-xs font-semibold text-center leading-tight transition-colors disabled:opacity-40 ${
                      mapTheme === opt.id
                        ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Track Color Mode */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">Color de la traza</p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'solid', label: 'Naranja' },
                    { id: 'speed', label: 'Por velocidad' },
                    { id: 'grade', label: 'Por pendiente' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isRecording}
                    onClick={() => {
                      stopPlayback();
                      setExportedVideo(null);
                      setTrackColorMode(opt.id);
                    }}
                    className={`min-h-[40px] min-w-0 px-2 py-2 rounded-xl border text-xs font-semibold text-center leading-tight transition-colors ${
                      trackColorMode === opt.id
                        ? 'border-orange-500 bg-orange-50 dark:bg-orange-950/30 text-orange-700 dark:text-orange-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Duration */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">Ritmo del recorrido</p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'short', label: 'Rápido' },
                    { id: 'normal', label: 'Normal' },
                    { id: 'detailed', label: 'Detallado' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isRecording}
                    onClick={() => {
                      stopPlayback();
                      setExportedVideo(null);
                      setDurationPreset(opt.id);
                    }}
                    className={`min-h-[42px] min-w-0 px-2 py-2 rounded-xl border text-xs font-semibold text-center leading-tight transition-colors ${
                      durationPreset === opt.id
                        ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Music Selector (Built-in offline tracks + Custom Audio File) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                  <Music className="w-3.5 h-3.5 text-orange-500" />
                  Música de fondo
                </p>
                <input
                  ref={audioFileInputRef}
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handlePickCustomMusic(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={isRecording || loadingCustomAudio}
                  onClick={() => audioFileInputRef.current?.click()}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-sky-700 dark:text-sky-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {loadingCustomAudio ? 'Cargando...' : 'Elegir MP3 del celu'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {MUSIC_PRESETS.map((track) => {
                  const active = musicPreset === track.id;
                  return (
                    <button
                      key={track.id}
                      type="button"
                      disabled={isRecording}
                      onClick={() => {
                        setMusicPreset(track.id);
                        setExportedVideo(null);
                      }}
                      className={`min-h-[48px] text-left px-3 py-2 rounded-xl border transition-colors ${
                        active
                          ? 'border-orange-500 bg-orange-50 dark:bg-orange-950/30 text-orange-900 dark:text-orange-200'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <p className="text-xs font-bold truncate">{track.name}</p>
                      <p className="text-[11px] opacity-75 truncate">{track.subtitle}</p>
                    </button>
                  );
                })}
              </div>

              {customAudioName && (
                <button
                  type="button"
                  disabled={isRecording}
                  onClick={() => {
                    setMusicPreset('custom');
                    setExportedVideo(null);
                  }}
                  className={`w-full min-h-[44px] text-left px-3 py-2 rounded-xl border transition-colors ${
                    musicPreset === 'custom'
                      ? 'border-orange-500 bg-orange-50 dark:bg-orange-950/30 text-orange-900 dark:text-orange-200'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <p className="text-xs font-bold truncate">Tu canción: {customAudioName}</p>
                </button>
              )}
            </div>

            {/* Export / Record Action */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
              {!isRecording ? (
                <button
                  type="button"
                  disabled={!mapReady}
                  onClick={() => void handleGenerateVideoFile()}
                  className="w-full min-h-[50px] rounded-2xl bg-orange-600 hover:bg-orange-700 text-white font-display text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm disabled:opacity-40"
                >
                  <Film className="w-4 h-4" />
                  {exportedVideo ? 'Volver a generar video' : 'Crear y grabar video'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleCancelRecording}
                  className="w-full min-h-[50px] rounded-2xl border border-rose-500/60 bg-rose-500/10 text-rose-600 dark:text-rose-300 font-bold text-sm"
                >
                  Cancelar grabación ({recordProgressPct}%)
                </button>
              )}

              {exportedVideo && !isRecording && (
                <div className="space-y-2 pt-1">
                  {exportedVideo.savedFolder && (
                    <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-500/30 rounded-xl px-3 py-2">
                      Guardado en {exportedVideo.savedFolder}/{exportedVideo.fileName}
                    </p>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={savingGallery}
                      onClick={() => void handleDownloadExported()}
                      className="min-h-[46px] min-w-0 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 text-center leading-tight disabled:opacity-50"
                    >
                      <Download className="w-4 h-4 shrink-0" />
                      <span>
                        {savingGallery
                          ? 'Guardando...'
                          : isNativeAndroid
                            ? 'Guardar en galería'
                            : 'Descargar video'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleShareExported()}
                      className="min-h-[46px] min-w-0 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 text-center leading-tight"
                    >
                      <Share2 className="w-4 h-4 text-orange-500 shrink-0" />
                      <span>{canNativeShare ? 'Compartir' : 'Guardar copia'}</span>
                    </button>
                  </div>

                  {driveToken && !offlineOnlyMode && (
                    <button
                      type="button"
                      disabled={uploadingDrive}
                      onClick={() => void handleUploadExportedToDrive()}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <HardDriveUpload className="w-4 h-4" />
                      {uploadingDrive ? 'Subiendo video a Drive...' : 'Guardar video en Google Drive'}
                    </button>
                  )}
                </div>
              )}

              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                El video se genera directo en tu celular con mapa 3D, distancia, velocidad máxima/promedio, perfil de altitud, fotos en su punto exacto y música (también funciona offline si tenés el mapa descargado).
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
    </>
  );
};
