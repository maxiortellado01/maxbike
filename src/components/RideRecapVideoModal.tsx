import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import * as maplibregl from 'maplibre-gl';
import {
  Check,
  Download,
  Film,
  HardDriveUpload,
  LayoutTemplate,
  Map as MapIcon,
  Music,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Sliders,
  Square,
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
import {
  createDefaultOverlayConfig,
  getAccentPalette,
  RECAP_ACCENTS,
  RECAP_DATA_PRESETS,
  RECAP_HUD_STYLES,
  RECAP_METRICS,
  renderRecapCompositeFrame,
  type RecapHudStyleId,
  type RecapMetricKey,
  type RecapOverlayConfig,
} from '../services/recapCanvasRenderer';
import {
  buildRecapTimeline,
  evaluateRecapFrame,
  type RecapAspectRatio,
  type RecapDurationPreset,
  type RecapFrameState,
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
type RecapQualityMode = 'smooth' | 'hd';
type StudioTab = 'style' | 'data' | 'map' | 'music';

const RECAP_GHOST_SRC = 'recap-ghost-route-src';
const RECAP_ACTIVE_SRC = 'recap-active-route-src';
const RECAP_CYCLIST_SRC = 'recap-cyclist-src';
const RECAP_PHOTOS_SRC = 'recap-photos-src';
const RECAP_DEM_SRC = 'recap-terrain-dem';

const TARGET_FPS = 30;
const FRAME_INTERVAL_MS = 1000 / TARGET_FPS;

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
      exaggeration: 1.5,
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
          'hillshade-exaggeration': 0.3,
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
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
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

const HudStyleMiniDiagram: React.FC<{ styleId: RecapHudStyleId; accentHex: string }> = ({
  styleId,
  accentHex,
}) => {
  if (styleId === 'cinematic-clean') {
    return (
      <div className="h-9 w-full rounded-lg bg-gradient-to-b from-slate-700/60 to-slate-950 p-1.5 flex items-end justify-between">
        <div className="space-y-0.5">
          <div className="h-1 w-4 bg-slate-400/70 rounded" />
          <div className="h-2.5 w-8 rounded-sm" style={{ backgroundColor: accentHex }} />
        </div>
        <div className="h-4 w-px bg-white/25" />
        <div className="space-y-0.5">
          <div className="h-1 w-4 bg-slate-400/70 rounded" />
          <div className="h-2.5 w-7 bg-white/90 rounded-sm" />
        </div>
      </div>
    );
  }
  if (styleId === 'pro-telemetry') {
    return (
      <div className="h-9 w-full rounded-lg bg-slate-900 p-1.5 flex items-center gap-1.5">
        <div
          className="w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0"
          style={{ borderColor: accentHex }}
        >
          <div className="w-2 h-1 bg-white rounded-sm" />
        </div>
        <div className="flex-1 h-6 rounded bg-slate-800/90 border border-slate-700 p-1 grid grid-cols-2 gap-1">
          <div className="h-1.5 bg-white/80 rounded-sm" />
          <div className="h-1.5 rounded-sm" style={{ backgroundColor: accentHex }} />
          <div className="col-span-2 h-1 bg-slate-600 rounded-sm" />
        </div>
      </div>
    );
  }
  if (styleId === 'floating-chips') {
    return (
      <div className="h-9 w-full rounded-lg bg-slate-800/70 p-1.5 flex items-end gap-1">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="flex-1 h-5 rounded-md bg-slate-950/90 border p-1 flex flex-col justify-between"
            style={{ borderColor: i === 0 ? accentHex : 'rgba(255,255,255,0.16)' }}
          >
            <div className="h-1 w-3/4 bg-slate-500 rounded" />
            <div
              className="h-1.5 w-full rounded-sm"
              style={{ backgroundColor: i === 0 ? accentHex : '#E2E8F0' }}
            />
          </div>
        ))}
      </div>
    );
  }
  if (styleId === 'retro-digital') {
    return (
      <div className="h-9 w-full rounded-lg bg-[#14171A] border border-slate-600 p-1 flex items-center">
        <div className="w-full h-full rounded bg-[#9EA890] px-1.5 py-0.5 flex items-center justify-between">
          <div className="h-2.5 w-6 bg-[#111610] rounded-[2px]" />
          <div className="h-2.5 w-5 bg-[#111610]/80 rounded-[2px]" />
          <div className="h-2.5 w-6 bg-[#111610]/70 rounded-[2px]" />
        </div>
      </div>
    );
  }
  if (styleId === 'sport-poster') {
    return (
      <div className="h-9 w-full rounded-lg bg-slate-800 p-1 flex items-end">
        <div className="w-full h-6 rounded bg-slate-100 overflow-hidden flex flex-col">
          <div className="h-1.5 w-full" style={{ backgroundColor: accentHex }} />
          <div className="flex-1 px-1.5 flex items-center justify-between">
            <div className="h-2 w-6 bg-slate-900 rounded-sm" />
            <div className="h-2 w-5 bg-slate-700 rounded-sm" />
            <div className="h-2 w-5 bg-slate-700 rounded-sm" />
          </div>
        </div>
      </div>
    );
  }
  // relive-classic
  return (
    <div className="h-9 w-full rounded-lg bg-slate-800 p-1 flex items-end">
      <div
        className="w-full h-6 rounded-md bg-slate-950/95 border px-1.5 py-1 flex flex-col justify-between"
        style={{ borderColor: accentHex }}
      >
        <div className="flex items-center justify-between gap-1">
          <div className="h-1.5 w-5 rounded-sm" style={{ backgroundColor: accentHex }} />
          <div className="h-1.5 w-5 bg-sky-400 rounded-sm" />
          <div className="h-1.5 w-4 bg-white/80 rounded-sm" />
        </div>
        <div className="h-1 w-full bg-slate-700 rounded-full overflow-hidden">
          <div className="h-full w-2/3" style={{ backgroundColor: accentHex }} />
        </div>
      </div>
    </div>
  );
};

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
  const isNativeAndroid = Capacitor.isNativePlatform();
  const satelliteUnavailable = offlineOnlyMode || !isOnline;

  const [activeTab, setActiveTab] = useState<StudioTab>('style');
  const [aspect, setAspect] = useState<RecapAspectRatio>('9:16');
  const [qualityMode, setQualityMode] = useState<RecapQualityMode>(() =>
    isNativeAndroid ? 'smooth' : 'hd'
  );
  const [mapTheme, setMapTheme] = useState<RecapMapTheme>(() =>
    satelliteUnavailable ? 'topo' : 'satellite'
  );
  const [overlayConfig, setOverlayConfig] = useState<RecapOverlayConfig>(() =>
    createDefaultOverlayConfig(ride)
  );
  const [trackColorMode, setTrackColorMode] = useState<TrackColorMode>(initialTrackColorMode);
  const [durationPreset, setDurationPreset] = useState<RecapDurationPreset>('normal');
  const [musicPreset, setMusicPreset] = useState<MusicPresetId>('summer-house');
  const [customAudioName, setCustomAudioName] = useState<string | null>(null);
  const [customAudioBuffer, setCustomAudioBuffer] = useState<AudioBuffer | null>(null);
  const [loadingCustomAudio, setLoadingCustomAudio] = useState(false);
  const [previewingTrackId, setPreviewingTrackId] = useState<MusicPresetId | null>(null);

  useEffect(() => {
    if (satelliteUnavailable && mapTheme === 'satellite') {
      setMapTheme('topo');
    }
  }, [mapTheme, satelliteUnavailable]);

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
  const [recordingStageLabel, setRecordingStageLabel] = useState('Grabando video...');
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

  const videoWidth = aspect === '9:16' ? (qualityMode === 'smooth' ? 540 : 720) : qualityMode === 'smooth' ? 960 : 1280;
  const videoHeight = aspect === '9:16' ? (qualityMode === 'smooth' ? 960 : 1280) : qualityMode === 'smooth' ? 540 : 720;

  const accentPalette = useMemo(
    () => getAccentPalette(overlayConfig.accent),
    [overlayConfig.accent]
  );

  const plan = useMemo(
    () =>
      buildRecapTimeline(ride, photos, aspect, durationPreset, {
        showIntro: overlayConfig.showIntro,
        showOutro: overlayConfig.showOutro,
      }),
    [aspect, durationPreset, overlayConfig.showIntro, overlayConfig.showOutro, photos, ride]
  );

  // Precompute track geometry ONCE per track/color change so per-frame updates never stall WebGL
  const precomputedTrack = useMemo(() => {
    const fullCoords: Array<[number, number]> = plan.points.map((p) => [p.lng, p.lat]);
    const coloredFC =
      trackColorMode === 'solid'
        ? null
        : (buildColoredTrackGeoJson(
            plan.points,
            trackColorMode,
            accentPalette.routeHex
          ) as unknown as GeoJSON.FeatureCollection);
    return {
      fullCoords,
      coloredFeatures: coloredFC ? coloredFC.features : [],
    };
  }, [accentPalette.routeHex, plan.points, trackColorMode]);

  const hiddenMapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const styleReadyRef = useRef(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioSessionRef = useRef<RecapAudioSession | null>(null);
  const previewAudioRef = useRef<RecapAudioSession | null>(null);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);
  const loadedImagesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const rafRef = useRef<number | null>(null);
  const currentSecRef = useRef(0);
  const isPlayingRef = useRef(false);
  const isRecordingRef = useRef(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const hasLiveMapRef = useRef(false);
  const lastUiTickRef = useRef(0);
  const lastTrackRenderKeyRef = useRef<string>('');
  const pendingFrameRef = useRef<RecapFrameState | null>(null);
  const overlayConfigRef = useRef<RecapOverlayConfig>(overlayConfig);

  hasLiveMapRef.current = hasLiveMap;
  isPlayingRef.current = isPlaying;
  isRecordingRef.current = isRecording;
  overlayConfigRef.current = overlayConfig;

  useEffect(() => {
    return () => {
      if (exportedVideo?.url) {
        URL.revokeObjectURL(exportedVideo.url);
      }
    };
  }, [exportedVideo]);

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

  useEffect(() => {
    audioSessionRef.current = new RecapAudioSession();
    previewAudioRef.current = new RecapAudioSession();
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
      previewAudioRef.current?.stop();
    };
  }, []);

  const stopTrackPreview = useCallback(() => {
    previewAudioRef.current?.stop();
    setPreviewingTrackId(null);
  }, []);

  const compositeFrameToCanvas = useCallback(
    (frame: RecapFrameState) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return;

      const map = mapRef.current;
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
        overlayConfig: overlayConfigRef.current,
      });
    },
    [caloriesKcal, plan, ride, videoHeight, videoWidth]
  );

  const syncMapSourcesForFrame = useCallback(
    (map: maplibregl.Map, tSec: number): RecapFrameState => {
      const frame = evaluateRecapFrame(plan, ride, tSec);

      map.jumpTo({
        center: frame.cameraCenter,
        zoom: frame.cameraZoom,
        pitch: frame.cameraPitch,
        bearing: frame.cameraBearing,
      });

      if (styleReadyRef.current) {
        // Avoid spamming setData if track position hasn't changed (intro/outro/photo pause)
        const trackKey = `${trackColorMode}:${accentPalette.routeHex}:${frame.currentTrackIndex}:${frame.currentPoint.lng.toFixed(5)},${frame.currentPoint.lat.toFixed(5)}`;
        if (trackKey !== lastTrackRenderKeyRef.current) {
          lastTrackRenderKeyRef.current = trackKey;
          const maxIdx = Math.min(precomputedTrack.fullCoords.length - 1, frame.currentTrackIndex);
          const tipCoord: [number, number] = [frame.currentPoint.lng, frame.currentPoint.lat];

          const activeSrc = map.getSource(RECAP_ACTIVE_SRC) as maplibregl.GeoJSONSource | undefined;
          if (activeSrc) {
            if (trackColorMode === 'solid') {
              const coords = precomputedTrack.fullCoords.slice(0, maxIdx + 1);
              coords.push(tipCoord);
              activeSrc.setData({
                type: 'FeatureCollection',
                features:
                  coords.length >= 2
                    ? [
                        {
                          type: 'Feature',
                          properties: { color: accentPalette.routeHex },
                          geometry: { type: 'LineString', coordinates: coords },
                        },
                      ]
                    : [],
              });
            } else {
              const segs = precomputedTrack.coloredFeatures.slice(0, maxIdx);
              if (maxIdx < precomputedTrack.fullCoords.length) {
                const prevCoord = precomputedTrack.fullCoords[maxIdx];
                const lastColor =
                  (precomputedTrack.coloredFeatures[Math.max(0, maxIdx - 1)]?.properties?.color as
                    | string
                    | undefined) ?? accentPalette.routeHex;
                segs.push({
                  type: 'Feature',
                  properties: { color: lastColor },
                  geometry: { type: 'LineString', coordinates: [prevCoord, tipCoord] },
                });
              }
              activeSrc.setData({ type: 'FeatureCollection', features: segs });
            }
          }

          const cyclistSrc = map.getSource(RECAP_CYCLIST_SRC) as
            | maplibregl.GeoJSONSource
            | undefined;
          if (cyclistSrc) {
            cyclistSrc.setData({
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  properties: {},
                  geometry: { type: 'Point', coordinates: tipCoord },
                },
              ],
            });
          }
        }
      }

      return frame;
    },
    [accentPalette.routeHex, plan, precomputedTrack, ride, trackColorMode]
  );

  const drawFrameAt = useCallback(
    (tSec: number) => {
      const map = mapRef.current;
      const frame = map
        ? syncMapSourcesForFrame(map, tSec)
        : evaluateRecapFrame(plan, ride, tSec);

      pendingFrameRef.current = frame;
      compositeFrameToCanvas(frame);
    },
    [compositeFrameToCanvas, plan, ride, syncMapSourcesForFrame]
  );

  // Keep route glow layer synced with accent color
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;
    try {
      if (map.getLayer('recap-active-route-glow')) {
        map.setPaintProperty('recap-active-route-glow', 'line-color', accentPalette.primary);
      }
      if (map.getLayer('recap-photos-dots')) {
        map.setPaintProperty('recap-photos-dots', 'circle-color', accentPalette.routeHex);
      }
    } catch {
      // Ignore paint race during style reload
    }
    lastTrackRenderKeyRef.current = '';
    if (!isPlayingRef.current && !isRecordingRef.current) {
      drawFrameAt(currentSecRef.current);
    }
  }, [accentPalette.primary, accentPalette.routeHex, drawFrameAt]);

  // Initialize hidden 3D MapLibre GL renderer whenever aspect, quality, or map theme changes
  useEffect(() => {
    const container = hiddenMapContainerRef.current;
    if (!container) return;

    let cancelled = false;
    setMapReady(false);
    styleReadyRef.current = false;
    lastTrackRenderKeyRef.current = '';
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
            'line-opacity': mapTheme === 'satellite' ? 0.52 : 0.34,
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
            'line-color': getAccentPalette(overlayConfigRef.current.accent).primary,
            'line-width': 12,
            'line-opacity': 0.3,
            'line-blur': 3,
          },
        });
        map.addLayer({
          id: 'recap-active-route-casing',
          type: 'line',
          source: RECAP_ACTIVE_SRC,
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#FFFFFF',
            'line-width': 7.5,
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
            'line-width': 4.8,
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
            'circle-color': getAccentPalette(overlayConfigRef.current.accent).routeHex,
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
            'circle-radius': 15,
            'circle-color': '#38BDF8',
            'circle-opacity': 0.28,
          },
        });
        map.addLayer({
          id: 'recap-cyclist-dot',
          type: 'circle',
          source: RECAP_CYCLIST_SRC,
          paint: {
            'circle-radius': 8.5,
            'circle-color': '#0284C7',
            'circle-stroke-color': '#FFFFFF',
            'circle-stroke-width': 3,
          },
        });
      }

      const canUseOnlineDem =
        !offlineOnlyMode && (typeof navigator === 'undefined' || navigator.onLine);
      if (mapTheme !== 'satellite' && canUseOnlineDem) {
        try {
          if (!map.getSource(RECAP_DEM_SRC)) {
            map.addSource(RECAP_DEM_SRC, TERRARIUM_DEM_SOURCE);
          }
          map.setTerrain({ source: RECAP_DEM_SRC, exaggeration: 1.4 });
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

      // Show a preview flyover frame by default so user immediately sees HUD + route!
      if (currentSecRef.current === 0 && plan.introEndSec > 0) {
        const previewT = Math.min(plan.flyoverEndSec - 0.5, plan.introEndSec + 3.2);
        currentSecRef.current = previewT;
        setCurrentSec(previewT);
      }

      drawFrameAt(currentSecRef.current);
      setMapReady(true);
    };

    // Whenever MapLibre finishes painting a WebGL frame, composite it immediately onto our 2D canvas
    const handleMapRender = () => {
      if (!styleReadyRef.current) return;
      if (pendingFrameRef.current) {
        compositeFrameToCanvas(pendingFrameRef.current);
      } else if (!isPlayingRef.current && !isRecordingRef.current) {
        drawFrameAt(currentSecRef.current);
      }
    };

    map.on('style.load', addRouteLayers);
    map.on('render', handleMapRender);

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
      map.off('render', handleMapRender);
      map.remove();
      mapRef.current = null;
      styleReadyRef.current = false;
    };
  }, [aspect, compositeFrameToCanvas, drawFrameAt, mapTheme, offlineOnlyMode, plan, qualityMode]);

  // Redraw preview immediately whenever user modifies HUD style, metrics, accent, or title
  useEffect(() => {
    if (!isPlayingRef.current && !isRecordingRef.current) {
      const clamped = Math.min(currentSecRef.current, plan.totalDurationSec);
      currentSecRef.current = clamped;
      setCurrentSec(clamped);
      drawFrameAt(clamped);
    }
  }, [drawFrameAt, overlayConfig, plan.totalDurationSec]);

  const ensureFlyoverPreview = useCallback(() => {
    if (isPlayingRef.current || isRecordingRef.current) return;
    if (
      currentSecRef.current < plan.introEndSec ||
      currentSecRef.current >= plan.flyoverEndSec
    ) {
      const midT = Math.min(
        plan.flyoverEndSec - 0.5,
        plan.introEndSec + Math.max(2.0, (plan.flyoverEndSec - plan.introEndSec) * 0.35)
      );
      currentSecRef.current = midT;
      setCurrentSec(midT);
    }
  }, [plan.flyoverEndSec, plan.introEndSec]);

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
      stopTrackPreview();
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
      let lastDrawAt = -Infinity;

      const tick = (now: number) => {
        if (!isPlayingRef.current) return;
        if (now - lastDrawAt >= FRAME_INTERVAL_MS - 1.5) {
          lastDrawAt = now;
          const elapsed = (now - wallStart) / 1000;
          const nextSec = Math.min(plan.totalDurationSec, startAt + elapsed);
          currentSecRef.current = nextSec;
          drawFrameAt(nextSec);

          if (now - lastUiTickRef.current > 110 || nextSec >= plan.totalDurationSec) {
            lastUiTickRef.current = now;
            setCurrentSec(nextSec);
          }

          if (nextSec >= plan.totalDurationSec) {
            stopPlayback();
            return;
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [
      customAudioBuffer,
      drawFrameAt,
      isMuted,
      musicPreset,
      plan.totalDurationSec,
      stopPlayback,
      stopTrackPreview,
    ]
  );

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
    previewAudioRef.current?.setMuted(next);
  };

  const handlePreviewMusic = (presetId: MusicPresetId) => {
    if (isRecording) return;
    if (previewingTrackId === presetId) {
      stopTrackPreview();
      return;
    }
    stopPlayback();
    if (presetId === 'none') {
      stopTrackPreview();
      return;
    }
    if (presetId === 'custom' && !customAudioBuffer) return;
    setPreviewingTrackId(presetId);
    previewAudioRef.current?.start({
      preset: presetId,
      customBuffer: customAudioBuffer,
      totalDurationSec: 18,
      muted: false,
      captureStream: false,
    });
  };

  const handlePickCustomMusic = async (file: File) => {
    setLoadingCustomAudio(true);
    try {
      const buf = await decodeCustomAudioFile(file);
      setCustomAudioBuffer(buf);
      setCustomAudioName(file.name);
      setMusicPreset('custom');
      setExportedVideo(null);
      onNotify(`Música cargada: ${file.name}`);
    } catch {
      onNotify('No se pudo leer ese archivo de audio. Probá con un MP3, M4A o WAV.');
    } finally {
      setLoadingCustomAudio(false);
    }
  };

  const handleToggleMetric = (key: RecapMetricKey) => {
    ensureFlyoverPreview();
    setExportedVideo(null);
    setOverlayConfig((prev) => {
      const exists = prev.metrics.includes(key);
      if (exists) {
        return { ...prev, metrics: prev.metrics.filter((m) => m !== key) };
      }
      if (prev.metrics.length >= 4) {
        // Keep up to 4 crisp HUD metrics — replace the oldest selection seamlessly
        return { ...prev, metrics: [...prev.metrics.slice(1), key] };
      }
      return { ...prev, metrics: [...prev.metrics, key] };
    });
  };

  const handleApplyDataPreset = (presetId: string) => {
    const preset = RECAP_DATA_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    ensureFlyoverPreview();
    setExportedVideo(null);
    setOverlayConfig((prev) => ({
      ...prev,
      hudStyle: preset.hudStyle,
      accent: preset.accent,
      metrics: [...preset.metrics],
      showElevationProfile: preset.showElevationProfile,
      showCallouts: preset.showCallouts,
    }));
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

  // Pre-warms MapLibre tiles along 4 route checkpoints before recording so tiles don't stall mid-video
  const prewarmMapTiles = async () => {
    const map = mapRef.current;
    if (!map || !hasLiveMapRef.current) return;
    const checkpoints = [0, 0.25, 0.55, 0.85];
    for (const frac of checkpoints) {
      if (!isRecordingRef.current) return;
      const t = plan.introEndSec + frac * Math.max(1, plan.flyoverEndSec - plan.introEndSec);
      syncMapSourcesForFrame(map, t);
      await new Promise((r) => setTimeout(r, 220));
    }
    if (!isRecordingRef.current) return;
    drawFrameAt(0);
    await new Promise((r) => setTimeout(r, 260));
  };

  const handleGenerateVideoFile = async () => {
    const canvas = canvasRef.current;
    if (!canvas || isRecording) return;

    if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
      onNotify('Tu navegador no permite grabar video directamente. Podés ver la vista previa en vivo.');
      return;
    }

    stopTrackPreview();
    stopPlayback();
    setExportedVideo(null);
    setIsRecording(true);
    isRecordingRef.current = true;
    setRecordProgressPct(0);
    setRecordingStageLabel('Cargando mapa 3D...');
    currentSecRef.current = 0;
    setCurrentSec(0);

    // Pre-warm map tiles so the GPU isn't downloading/decoding tiles while encoding video
    await prewarmMapTiles();
    if (!isRecordingRef.current) return;

    setRecordingStageLabel('Grabando video fluido...');

    const { mimeType, ext } = pickSupportedRecorderMime();
    const videoStream = canvas.captureStream(TARGET_FPS);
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

    const bitrate =
      qualityMode === 'smooth'
        ? aspect === '9:16'
          ? 2_800_000
          : 3_200_000
        : aspect === '9:16'
          ? 4_200_000
          : 4_800_000;

    const chunks: BlobPart[] = [];
    let recorder: MediaRecorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(combinedStream, {
            mimeType,
            videoBitsPerSecond: bitrate,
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

    recorder.start(300);

    const wallStart = performance.now();
    let lastDrawAt = -Infinity;

    const runRecordLoop = (now: number) => {
      if (!isRecordingRef.current) return;
      if (now - lastDrawAt >= FRAME_INTERVAL_MS - 1.5) {
        lastDrawAt = now;
        const elapsed = (now - wallStart) / 1000;
        const clamped = Math.min(plan.totalDurationSec, elapsed);
        currentSecRef.current = clamped;
        drawFrameAt(clamped);

        const pct = Math.min(100, Math.round((clamped / plan.totalDurationSec) * 100));
        if (now - lastUiTickRef.current > 240 || pct === 100) {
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
      (overlayConfig.customTitle.trim() || ride.title)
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
          title: `MaxBike · ${overlayConfig.customTitle.trim() || ride.title}`,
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

  const canNativeShare =
    isNativeAndroid || (typeof navigator !== 'undefined' && typeof navigator.share === 'function');

  return (
    <>
      {/* Hidden offscreen 3D MapLibre surface kept outside the modal flex layout */}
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
            stopTrackPreview();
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
                Estudio de video 3D · {overlayConfig.customTitle.trim() || ride.title}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate tabular-nums">
                {formatDistanceKm(ride.distanceMeters)} km · +{ride.elevationGainM} m · {photos.length} foto(s) · {Math.round(plan.totalDurationSec)} s
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                handleCancelRecording();
                stopTrackPreview();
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
            <div className="lg:col-span-6 xl:col-span-7 flex flex-col items-center gap-3.5">
              <div
                className={`relative w-full rounded-2xl overflow-hidden bg-[#090E17] border border-slate-800 shadow-xl flex items-center justify-center ${
                  aspect === '9:16' ? 'max-w-[320px] sm:max-w-[350px] aspect-[9/16]' : 'aspect-video'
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
                  <div className="absolute top-3 inset-x-3 rounded-xl bg-slate-950/90 border border-orange-500/60 px-3 py-2 flex items-center justify-between text-xs text-white">
                    <span className="font-semibold text-orange-300">{recordingStageLabel}</span>
                    <span className="font-mono tabular-nums font-bold">{recordProgressPct}%</span>
                  </div>
                )}
              </div>

              {/* Scrubber & Transport Bar */}
              <div className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 p-3.5 space-y-2.5">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    disabled={!mapReady || isRecording}
                    onClick={() => (isPlaying ? stopPlayback() : startPlayback())}
                    aria-label={isPlaying ? 'Pausar vista previa' : 'Reproducir vista previa'}
                    className="min-h-[44px] min-w-[44px] rounded-xl bg-sky-600 hover:bg-sky-700 text-white flex items-center justify-center disabled:opacity-40 shrink-0"
                  >
                    {isPlaying ? (
                      <Pause className="w-5 h-5 fill-current" />
                    ) : (
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    )}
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
                          : 'Vista previa 30 fps'}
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
                    {isMuted ? (
                      <VolumeX className="w-4 h-4 text-slate-400" />
                    ) : (
                      <Volume2 className="w-4 h-4 text-sky-500" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Right: Tabbed Customization Studio + Export */}
            <div className="lg:col-span-6 xl:col-span-5 space-y-4">
              {/* Studio Section Tabs */}
              <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                {(
                  [
                    { id: 'style', label: 'Estilo', icon: LayoutTemplate },
                    { id: 'data', label: 'Datos', icon: Sliders },
                    { id: 'map', label: 'Mapa', icon: MapIcon },
                    { id: 'music', label: 'Música', icon: Music },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      disabled={isRecording}
                      onClick={() => setActiveTab(tab.id)}
                      className={`min-h-[44px] px-2 py-2 rounded-xl text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* TAB 1: ESTILO (Presets + Visual HUD Templates + Accent + Custom Title) */}
              {activeTab === 'style' && (
                <div className="space-y-4">
                  {/* 1-Tap Preset Combos */}
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      Estilos listos para usar
                    </p>
                    <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
                      {RECAP_DATA_PRESETS.map((preset) => {
                        const isMatch =
                          overlayConfig.hudStyle === preset.hudStyle &&
                          overlayConfig.accent === preset.accent &&
                          overlayConfig.metrics.join(',') === preset.metrics.join(',');
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            disabled={isRecording}
                            onClick={() => handleApplyDataPreset(preset.id)}
                            className={`shrink-0 min-h-[46px] px-3 py-2 rounded-xl border text-left transition-colors ${
                              isMatch
                                ? 'border-orange-500 bg-orange-50 dark:bg-orange-950/30 text-orange-900 dark:text-orange-200'
                                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/60 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            <p className="text-xs font-bold whitespace-nowrap">{preset.name}</p>
                            <p className="text-[11px] opacity-75 whitespace-nowrap">{preset.subtitle}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 6 Visual HUD Layouts */}
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      Diseño de los datos en pantalla
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {RECAP_HUD_STYLES.map((st) => {
                        const active = overlayConfig.hudStyle === st.id;
                        return (
                          <button
                            key={st.id}
                            type="button"
                            disabled={isRecording}
                            onClick={() => {
                              ensureFlyoverPreview();
                              setExportedVideo(null);
                              setOverlayConfig((prev) => ({ ...prev, hudStyle: st.id }));
                            }}
                            className={`p-2.5 rounded-xl border text-left space-y-2 transition-colors ${
                              active
                                ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/30 text-slate-900 dark:text-white'
                                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                            }`}
                          >
                            <HudStyleMiniDiagram styleId={st.id} accentHex={accentPalette.primary} />
                            <div>
                              <p className="text-xs font-bold truncate">{st.name}</p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {st.subtitle}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Accent Color */}
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      Color de acento
                    </p>
                    <div className="grid grid-cols-5 gap-2">
                      {RECAP_ACCENTS.map((acc) => {
                        const active = overlayConfig.accent === acc.id;
                        return (
                          <button
                            key={acc.id}
                            type="button"
                            disabled={isRecording}
                            onClick={() => {
                              ensureFlyoverPreview();
                              setExportedVideo(null);
                              setOverlayConfig((prev) => ({ ...prev, accent: acc.id }));
                            }}
                            className={`min-h-[44px] rounded-xl border flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
                              active
                                ? 'border-slate-900 dark:border-white bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            <span
                              className="w-4 h-4 rounded-full border border-black/15"
                              style={{ backgroundColor: acc.primary }}
                            />
                            <span>{acc.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Custom Title & Subtitle */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        Título del video
                      </span>
                      <input
                        type="text"
                        maxLength={48}
                        disabled={isRecording}
                        value={overlayConfig.customTitle}
                        onChange={(e) => {
                          setExportedVideo(null);
                          setOverlayConfig((prev) => ({ ...prev, customTitle: e.target.value }));
                        }}
                        placeholder={ride.title}
                        className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        Subtítulo opcional
                      </span>
                      <input
                        type="text"
                        maxLength={48}
                        disabled={isRecording}
                        value={overlayConfig.customSubtitle}
                        onChange={(e) => {
                          setExportedVideo(null);
                          setOverlayConfig((prev) => ({ ...prev, customSubtitle: e.target.value }));
                        }}
                        placeholder={`${ride.region} · fecha`}
                        className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* TAB 2: DATOS (Relive-style individual metric selector & overlays) */}
              {activeTab === 'data' && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        Métricas en pantalla (hasta 4)
                      </p>
                      <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {overlayConfig.metrics.length}/4 activas
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {RECAP_METRICS.map((m) => {
                        const slotIndex = overlayConfig.metrics.indexOf(m.key);
                        const active = slotIndex >= 0;
                        return (
                          <button
                            key={m.key}
                            type="button"
                            disabled={isRecording}
                            onClick={() => handleToggleMetric(m.key)}
                            className={`min-h-[48px] px-2.5 py-2 rounded-xl border text-left flex flex-col justify-between transition-colors ${
                              active
                                ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/35 text-sky-900 dark:text-sky-100'
                                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-bold truncate">{m.label}</span>
                              {active && (
                                <span className="text-[10px] font-mono font-extrabold text-sky-600 dark:text-sky-300 shrink-0">
                                  #{slotIndex + 1}
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] opacity-70 truncate">
                              {m.unit || 'hh:mm:ss'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Extra Elements Toggles */}
                  <div className="space-y-2 pt-1 border-t border-slate-200 dark:border-slate-800">
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      Elementos del video
                    </p>
                    <div className="grid grid-cols-1 gap-1.5">
                      {(
                        [
                          {
                            key: 'showElevationProfile',
                            label: 'Perfil de altitud en vivo',
                            desc: 'Curva de montaña animada abajo',
                          },
                          {
                            key: 'showCallouts',
                            label: 'Carteles de hitos',
                            desc: 'Velocidad máxima y punto más alto',
                          },
                          {
                            key: 'showHeader',
                            label: 'Título y logo arriba',
                            desc: 'Nombre del recorrido durante el vuelo',
                          },
                          {
                            key: 'showIntro',
                            label: 'Portada inicial (Intro)',
                            desc: 'Presentación de 2.6 s al comenzar',
                          },
                          {
                            key: 'showOutro',
                            label: 'Tarjeta de resumen final',
                            desc: 'Estadísticas completas y fotos al cerrar',
                          },
                        ] as const
                      ).map((item) => {
                        const checked = overlayConfig[item.key];
                        return (
                          <button
                            key={item.key}
                            type="button"
                            disabled={isRecording}
                            onClick={() => {
                              if (
                                item.key === 'showElevationProfile' ||
                                item.key === 'showCallouts' ||
                                item.key === 'showHeader'
                              ) {
                                ensureFlyoverPreview();
                              }
                              setExportedVideo(null);
                              setOverlayConfig((prev) => ({
                                ...prev,
                                [item.key]: !prev[item.key],
                              }));
                            }}
                            className="min-h-[46px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                                {item.label}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {item.desc}
                              </p>
                            </div>
                            <span
                              className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                                checked
                                  ? 'bg-sky-600 border-sky-600 text-white'
                                  : 'border-slate-300 dark:border-slate-600'
                              }`}
                            >
                              {checked && <Check className="w-3.5 h-3.5" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: MAPA (Aspect, Fluency/Resolution, 3D Theme, Track Color, Pace) */}
              {activeTab === 'map' && (
                <div className="space-y-4">
                  {/* Format & Resolution */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        Formato
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          disabled={isRecording}
                          onClick={() => {
                            stopPlayback();
                            setExportedVideo(null);
                            setAspect('9:16');
                          }}
                          className={`min-h-[42px] px-2 rounded-xl border text-xs font-semibold transition-colors ${
                            aspect === '9:16'
                              ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          9:16 Reels
                        </button>
                        <button
                          type="button"
                          disabled={isRecording}
                          onClick={() => {
                            stopPlayback();
                            setExportedVideo(null);
                            setAspect('16:9');
                          }}
                          className={`min-h-[42px] px-2 rounded-xl border text-xs font-semibold transition-colors ${
                            aspect === '16:9'
                              ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          16:9 Horiz.
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        Fluidez de grabación
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          disabled={isRecording}
                          onClick={() => {
                            stopPlayback();
                            setExportedVideo(null);
                            setQualityMode('smooth');
                          }}
                          className={`min-h-[42px] px-2 rounded-xl border text-xs font-semibold transition-colors ${
                            qualityMode === 'smooth'
                              ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/35 text-emerald-700 dark:text-emerald-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          Fluido 540p
                        </button>
                        <button
                          type="button"
                          disabled={isRecording}
                          onClick={() => {
                            stopPlayback();
                            setExportedVideo(null);
                            setQualityMode('hd');
                          }}
                          className={`min-h-[42px] px-2 rounded-xl border text-xs font-semibold transition-colors ${
                            qualityMode === 'hd'
                              ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          HD 720p
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Map Style */}
                  <div className="space-y-1.5">
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      Mapa 3D del territorio
                    </p>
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
                          className={`min-h-[42px] px-2.5 py-2 rounded-xl border text-xs font-semibold text-center transition-colors disabled:opacity-40 ${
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
                  <div className="space-y-1.5">
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      Color de la traza
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'solid', label: 'Color tema' },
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
                          className={`min-h-[42px] px-2 py-2 rounded-xl border text-xs font-semibold text-center transition-colors ${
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
                  <div className="space-y-1.5">
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      Ritmo del recorrido
                    </p>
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
                          className={`min-h-[42px] px-2 py-2 rounded-xl border text-xs font-semibold text-center transition-colors ${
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
                </div>
              )}

              {/* TAB 4: MÚSICA (8 Studio Tracks + Instant Preview + Custom Audio) */}
              {activeTab === 'music' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      Elegí tema musical (tocá ▶ para probar)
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
                      className="min-h-[36px] px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-sky-700 dark:text-sky-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      {loadingCustomAudio ? 'Cargando...' : 'MP3 del celu'}
                    </button>
                  </div>

                  {customAudioName && (
                    <div
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border transition-colors ${
                        musicPreset === 'custom'
                          ? 'border-orange-500 bg-orange-50 dark:bg-orange-950/30 text-orange-900 dark:text-orange-100'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={isRecording}
                        onClick={() => {
                          setMusicPreset('custom');
                          setExportedVideo(null);
                        }}
                        className="flex-1 min-w-0 text-left"
                      >
                        <p className="text-xs font-bold truncate">Tu canción: {customAudioName}</p>
                        <p className="text-[11px] opacity-75">Audio propio cargado</p>
                      </button>
                      <button
                        type="button"
                        disabled={isRecording}
                        onClick={() => handlePreviewMusic('custom')}
                        aria-label="Escuchar canción cargada"
                        className="min-h-[38px] min-w-[38px] rounded-lg bg-slate-900/10 dark:bg-white/10 flex items-center justify-center shrink-0"
                      >
                        {previewingTrackId === 'custom' ? (
                          <Square className="w-3.5 h-3.5 fill-current" />
                        ) : (
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                        )}
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[300px] overflow-y-auto pr-0.5">
                    {MUSIC_PRESETS.map((track) => {
                      const active = musicPreset === track.id;
                      const previewing = previewingTrackId === track.id;
                      return (
                        <div
                          key={track.id}
                          className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border transition-colors ${
                            active
                              ? 'border-orange-500 bg-orange-50 dark:bg-orange-950/30 text-orange-900 dark:text-orange-100'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/40 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <button
                            type="button"
                            disabled={isRecording}
                            onClick={() => {
                              setMusicPreset(track.id);
                              setExportedVideo(null);
                              if (track.id === 'none') stopTrackPreview();
                            }}
                            className="flex-1 min-w-0 text-left py-0.5"
                          >
                            <p className="text-xs font-bold truncate">{track.name}</p>
                            <p className="text-[11px] opacity-75 truncate">
                              {track.bpm > 0 ? `${track.mood} · ${track.bpm} BPM` : track.subtitle}
                            </p>
                          </button>

                          {track.id !== 'none' && (
                            <button
                              type="button"
                              disabled={isRecording}
                              onClick={() => {
                                setMusicPreset(track.id);
                                setExportedVideo(null);
                                handlePreviewMusic(track.id);
                              }}
                              aria-label={
                                previewing
                                  ? `Detener vista previa de ${track.name}`
                                  : `Escuchar ${track.name}`
                              }
                              className={`min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                                previewing
                                  ? 'bg-orange-500 text-white'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                              }`}
                            >
                              {previewing ? (
                                <Square className="w-3.5 h-3.5 fill-current" />
                              ) : (
                                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                              )}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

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
                  Tip: en celulares, el modo <strong>Fluido 540p</strong> en la pestaña Mapa graba a 30 fps sin tirones y se ve nítido en WhatsApp e Instagram.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
