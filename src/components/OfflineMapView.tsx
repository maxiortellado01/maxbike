import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowUp,
  Bike,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Compass,
  CornerUpLeft,
  CornerUpRight,
  Download,
  Droplets,
  Edit3,
  Flag,
  Flame,
  FolderOpen,
  Fuel,
  Gauge,
  Globe,
  Home,
  Layers,
  Loader2,
  MapPin,
  Maximize2,
  Minimize2,
  Mountain,
  Navigation,
  RotateCcw,
  Route,
  Save,
  Search,
  Settings2,
  Share2,
  ShoppingBag,
  Trash2,
  Undo2,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import { ARGENTINA_NATIONAL_CENTER } from '../data/argentinaRegions';
import { formatBytes, formatDistanceKm } from '../services/geoMath';
import { getAllPhotoPinsLocal, getPhotoByIdLocal, type PhotoPinMeta } from '../services/offlineDb';
import {
  computePlannedRoute,
  fetchRouteElevationProfile,
  parseGpxToPlannedRouteDraft,
  shareOrDownloadPlannedRouteGpx,
  type RouteElevationProfile,
} from '../services/routePlanner';
import {
  ARGENTINA_PMTILES_RELEASE_URL,
  cancelArgentinaVectorMapDownload,
  deleteOfflineVectorMap,
  downloadArgentinaVectorMap,
  getVectorMapStatus,
  importLocalPMTilesFile,
  type PoiFilterCategory,
  type VectorDownloadProgress,
  type VectorMapStatus,
} from '../services/vectorMapService';
import { CUSTOM_MARKER_META } from '../services/riderPrefs';
import type { TrackerStatus } from '../hooks/useRideTracker';
import type {
  CustomMapMarker,
  CustomMapMarkerCategory,
  GuideNavigationStatus,
  GuidePoint,
  GuideRoute,
  MapLayerStyle,
  PlannedRoute,
  Ride,
  RidePhoto,
  RoutePlanMode,
  RouteTurnCue,
  TrackColorMode,
  TrackPoint,
  TurnDirection,
} from '../types/ride';
import { VectorOfflineMap, type VectorMapFeatureHit } from './VectorOfflineMap';

interface OfflineMapViewProps {
  isDark: boolean;
  gpsLat: number | null;
  gpsLng: number | null;
  gpsAccuracyM: number | null;
  trackerStatus?: TrackerStatus;
  liveSpeedKmh?: number;
  liveDistanceMeters?: number;
  trackPoints: TrackPoint[];
  trackColorMode: TrackColorMode;
  onChangeTrackColorMode: (mode: TrackColorMode) => void;
  guideRoute: GuideRoute | null;
  guideStatus?: GuideNavigationStatus | null;
  onImportGpxFile: (file: File) => Promise<void>;
  onClearGuideRoute: () => void;
  onReturnToStart?: () => Promise<void>;
  onOpenOdometerFullscreen?: () => void;
  plannedRoutes: PlannedRoute[];
  onSavePlannedRoute: (
    route: Omit<PlannedRoute, 'ownerId' | 'synced'>,
    followNow: boolean
  ) => Promise<void>;
  onDeletePlannedRoute: (routeId: string) => Promise<void>;
  onFollowPlannedRoute: (route: PlannedRoute) => void;
  customMarkers: CustomMapMarker[];
  onSaveCustomMarker: (draft: Omit<CustomMapMarker, 'ownerId' | 'synced'>) => Promise<void>;
  onDeleteCustomMarker: (markerId: string) => Promise<void>;
  onNotify?: (msg: string) => void;
  autoStartPlannerTrigger?: number;
  savedRides?: Ride[];
  photos: RidePhoto[];
  offlineOnlyMode: boolean;
  onToggleOfflineOnly: (next: boolean) => void;
  layerStyle: MapLayerStyle;
  onChangeLayerStyle: (style: MapLayerStyle) => void;
  onSelectPhoto: (photo: RidePhoto) => void;
}

const POI_CATEGORIES: { id: PoiFilterCategory; label: string; icon: React.ReactNode }[] = [
  { id: 'all', label: 'Todos', icon: <MapPin className="w-3.5 h-3.5" /> },
  { id: 'bicycle', label: 'Bicicleterías', icon: <Bike className="w-3.5 h-3.5" /> },
  { id: 'fuel', label: 'Estaciones', icon: <Fuel className="w-3.5 h-3.5" /> },
  { id: 'food', label: 'Almacenes', icon: <ShoppingBag className="w-3.5 h-3.5" /> },
  { id: 'water_health', label: 'Agua / Salud', icon: <Droplets className="w-3.5 h-3.5" /> },
];

export const OfflineMapView: React.FC<OfflineMapViewProps> = ({
  isDark,
  gpsLat,
  gpsLng,
  gpsAccuracyM,
  trackerStatus = 'idle',
  liveSpeedKmh = 0,
  liveDistanceMeters = 0,
  trackPoints,
  trackColorMode,
  onChangeTrackColorMode,
  guideRoute,
  guideStatus = null,
  onImportGpxFile,
  onClearGuideRoute,
  onReturnToStart,
  onOpenOdometerFullscreen,
  plannedRoutes,
  onSavePlannedRoute,
  onDeletePlannedRoute,
  onFollowPlannedRoute,
  customMarkers,
  onSaveCustomMarker,
  onDeleteCustomMarker,
  onNotify,
  autoStartPlannerTrigger = 0,
  savedRides = [],
  photos,
  offlineOnlyMode,
  onToggleOfflineOnly,
  layerStyle,
  onChangeLayerStyle,
  onSelectPhoto,
}) => {
  const [returningToStart, setReturningToStart] = useState(false);
  const [vectorStatus, setVectorStatus] = useState<VectorMapStatus>({
    available: false,
    sourceKind: 'none',
    sizeBytes: 0,
    partialBytes: 0,
    downloading: false,
    modifiedAt: 0,
  });
  const [mapMode, setMapMode] = useState<'offline-vector' | 'online-vector' | 'no-map-offline'>('online-vector');
  const [mapView, setMapView] = useState<{ lat: number; lng: number; zoom: number }>({
    lat: gpsLat ?? ARGENTINA_NATIONAL_CENTER[0],
    lng: gpsLng ?? ARGENTINA_NATIONAL_CENTER[1],
    zoom: gpsLat !== null ? 13 : 5,
  });

  const [downloadProgress, setDownloadProgress] = useState<VectorDownloadProgress | null>(null);
  const [importProgress, setImportProgress] = useState<{ done: number; total: number } | null>(null);
  const [downloadUrl, setDownloadUrl] = useState(ARGENTINA_PMTILES_RELEASE_URL);
  const [showSourceConfig, setShowSourceConfig] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [poiFilter, setPoiFilter] = useState<PoiFilterCategory>('all');
  const [poiSearch, setPoiSearch] = useState('');
  const [visiblePois, setVisiblePois] = useState<VectorMapFeatureHit[]>([]);
  const [flyToTarget, setFlyToTarget] = useState<{ lat: number; lng: number; zoom?: number; seq: number } | null>(null);

  const [centerTrigger, setCenterTrigger] = useState(0);
  const [showManagerMobile, setShowManagerMobile] = useState(true);
  const [showSavedRides, setShowSavedRides] = useState(true);
  const [heatmapMode, setHeatmapMode] = useState(false);
  const [savedPhotoPins, setSavedPhotoPins] = useState<PhotoPinMeta[]>([]);
  const [isMapFullscreen, setIsMapFullscreen] = useState(false);
  const [fsSheetCollapsed, setFsSheetCollapsed] = useState(false);

  // Interactive Route Planner state
  const [plannerActive, setPlannerActive] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [editingCreatedAtMs, setEditingCreatedAtMs] = useState<number | null>(null);
  const [planName, setPlanName] = useState('');
  const [planMode, setPlanMode] = useState<RoutePlanMode>('bike');
  const [planWaypoints, setPlanWaypoints] = useState<GuidePoint[]>([]);
  const [planRoutePoints, setPlanRoutePoints] = useState<GuidePoint[]>([]);
  const [planTurns, setPlanTurns] = useState<RouteTurnCue[]>([]);
  const [planDistanceM, setPlanDistanceM] = useState(0);
  const [planEstMin, setPlanEstMin] = useState(0);
  const [planElevation, setPlanElevation] = useState<RouteElevationProfile | null>(null);
  const [planEleLoading, setPlanEleLoading] = useState(false);
  const [planFallbackNotice, setPlanFallbackNotice] = useState(false);
  const [planComputing, setPlanComputing] = useState(false);
  const [planSaving, setPlanSaving] = useState(false);

  // Personal Map Markers state (#7)
  const [markerModeActive, setMarkerModeActive] = useState(false);
  const [pendingMarkerCoords, setPendingMarkerCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [markerName, setMarkerName] = useState('');
  const [markerCategory, setMarkerCategory] = useState<CustomMapMarkerCategory>('water');
  const [markerNote, setMarkerNote] = useState('');
  const [markerSaving, setMarkerSaving] = useState(false);
  const [selectedMarker, setSelectedMarker] = useState<CustomMapMarker | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const gpxGuideInputRef = useRef<HTMLInputElement | null>(null);
  const gpxImportPlanInputRef = useRef<HTMLInputElement | null>(null);
  const isNativeAndroid = Capacitor.isNativePlatform();

  // Open planner automatically when requested from Odometer shortcut
  useEffect(() => {
    if (autoStartPlannerTrigger > 0) {
      setMarkerModeActive(false);
      setPlannerActive(true);
      setIsMapFullscreen(true);
      setFsSheetCollapsed(false);
    }
  }, [autoStartPlannerTrigger]);

  // Lock body scroll & handle Escape key when fullscreen map workspace is open
  useEffect(() => {
    if (!isMapFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setIsMapFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isMapFullscreen]);

  // Recalculate planned route geometry, turn cues, and elevation profile whenever waypoints or mode change
  useEffect(() => {
    if (!plannerActive) return;
    if (planWaypoints.length < 2) {
      setPlanRoutePoints(planWaypoints);
      setPlanTurns([]);
      setPlanDistanceM(0);
      setPlanEstMin(0);
      setPlanElevation(null);
      setPlanEleLoading(false);
      setPlanFallbackNotice(false);
      setPlanComputing(false);
      return;
    }

    let cancelled = false;
    setPlanComputing(true);
    setPlanElevation(null);
    const timer = window.setTimeout(() => {
      void computePlannedRoute(planWaypoints, planMode, offlineOnlyMode)
        .then((res) => {
          if (cancelled) return;
          setPlanRoutePoints(res.points);
          setPlanTurns(res.turns);
          setPlanDistanceM(res.totalDistanceMeters);
          setPlanEstMin(res.estimatedMinutes);
          setPlanFallbackNotice(res.usedFallbackDirect);
          setPlanComputing(false);

          // Fetch elevation profile asynchronously without blocking route drawing
          setPlanEleLoading(true);
          void fetchRouteElevationProfile(res.points, offlineOnlyMode)
            .then((ele) => {
              if (cancelled) return;
              setPlanElevation(ele);
              if (ele) {
                setPlanRoutePoints(ele.pointsWithEle);
              }
            })
            .finally(() => {
              if (!cancelled) setPlanEleLoading(false);
            });
        })
        .catch(() => {
          if (!cancelled) setPlanComputing(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [offlineOnlyMode, planMode, planWaypoints, plannerActive]);

  const handleTogglePlanner = () => {
    setPlannerActive((prev) => {
      const next = !prev;
      if (next) {
        setMarkerModeActive(false);
        setPendingMarkerCoords(null);
        setFsSheetCollapsed(false);
      } else {
        setEditingPlanId(null);
        setEditingCreatedAtMs(null);
      }
      return next;
    });
  };

  const handleToggleMarkerMode = () => {
    setMarkerModeActive((prev) => {
      const next = !prev;
      if (next) {
        setPlannerActive(false);
        setSelectedMarker(null);
        setFsSheetCollapsed(false);
      } else {
        setPendingMarkerCoords(null);
        setMarkerName('');
        setMarkerNote('');
      }
      return next;
    });
  };

  const handleUseCurrentGpsForMarker = () => {
    if (gpsLat === null || gpsLng === null) return;
    const coords = { lat: Number(gpsLat.toFixed(6)), lng: Number(gpsLng.toFixed(6)) };
    setPendingMarkerCoords(coords);
    setFlyToTarget({ lat: coords.lat, lng: coords.lng, zoom: 16, seq: Date.now() });
  };

  const handleSaveNewMarker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingMarkerCoords || markerSaving) return;
    setMarkerSaving(true);
    try {
      const now = Date.now();
      const meta = CUSTOM_MARKER_META[markerCategory];
      const cleanName = (markerName.trim() || meta.label).slice(0, 80);
      await onSaveCustomMarker({
        id: `mkr_${now}_${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        category: markerCategory,
        note: markerNote.trim().slice(0, 240),
        lat: pendingMarkerCoords.lat,
        lng: pendingMarkerCoords.lng,
        createdAtMs: now,
        updatedAtMs: now,
      });
      setPendingMarkerCoords(null);
      setMarkerName('');
      setMarkerNote('');
      setMarkerModeActive(false);
    } finally {
      setMarkerSaving(false);
    }
  };

  const handleMapClickUnified = (coords: { lat: number; lng: number }) => {
    if (plannerActive) {
      setPlanWaypoints((prev) => {
        if (prev.length >= 45) return prev;
        return [...prev, coords];
      });
      return;
    }
    if (markerModeActive) {
      setPendingMarkerCoords(coords);
    }
  };

  const handleMovePlannerWaypoint = (index: number, coords: { lat: number; lng: number }) => {
    setPlanWaypoints((prev) => prev.map((wp, idx) => (idx === index ? coords : wp)));
  };

  const handleAddGpsAsWaypoint = () => {
    if (gpsLat === null || gpsLng === null) return;
    setPlanWaypoints((prev) => {
      if (prev.length >= 45) return prev;
      return [...prev, { lat: Number(gpsLat.toFixed(6)), lng: Number(gpsLng.toFixed(6)) }];
    });
  };

  const handleUndoWaypoint = () => {
    setPlanWaypoints((prev) => prev.slice(0, -1));
  };

  const handleReverseWaypoints = () => {
    setPlanWaypoints((prev) => [...prev].reverse());
  };

  const handleClearPlanner = () => {
    setPlanWaypoints([]);
    setPlanRoutePoints([]);
    setPlanTurns([]);
    setPlanDistanceM(0);
    setPlanEstMin(0);
    setPlanElevation(null);
    setPlanEleLoading(false);
    setPlanName('');
    setEditingPlanId(null);
    setEditingCreatedAtMs(null);
    setPlanFallbackNotice(false);
  };

  const handleEditSavedPlan = (route: PlannedRoute) => {
    setPlannerActive(true);
    setEditingPlanId(route.id);
    setEditingCreatedAtMs(route.createdAtMs);
    setPlanName(route.name);
    setPlanMode(route.mode);
    setPlanWaypoints(route.waypoints);
    setPlanRoutePoints(route.points);
    setPlanTurns(route.turns);
    setPlanDistanceM(route.totalDistanceMeters);
    setPlanEstMin(route.estimatedMinutes);
    if (route.waypoints[0]) {
      setFlyToTarget({
        lat: route.waypoints[0].lat,
        lng: route.waypoints[0].lng,
        zoom: 13.5,
        seq: Date.now(),
      });
    }
  };

  const handleConfirmSavePlan = async (followNow: boolean) => {
    if (planWaypoints.length < 2 || planRoutePoints.length < 2 || planComputing) return;
    setPlanSaving(true);
    try {
      const now = Date.now();
      const defaultName = `Ruta ${formatDistanceKm(planDistanceM)} km (${new Date(now).toLocaleDateString('es-AR', {
        day: '2-digit',
        month: '2-digit',
      })})`;
      const cleanName = (planName.trim() || defaultName).slice(0, 120);
      const id = editingPlanId || `plan_${now}_${Math.random().toString(36).slice(2, 6)}`;
      await onSavePlannedRoute(
        {
          id,
          name: cleanName,
          mode: planMode,
          waypoints: planWaypoints,
          points: planElevation?.pointsWithEle ?? planRoutePoints,
          turns: planTurns,
          totalDistanceMeters: planDistanceM,
          estimatedMinutes: planEstMin,
          elevationGainM: planElevation?.gainM,
          createdAtMs: editingCreatedAtMs || now,
          updatedAtMs: now,
        },
        followNow
      );
      setPlannerActive(false);
      handleClearPlanner();
    } finally {
      setPlanSaving(false);
    }
  };

  const handleSharePlannedRoute = async (route: PlannedRoute) => {
    try {
      const result = await shareOrDownloadPlannedRouteGpx(route);
      onNotify?.(
        result === 'shared'
          ? `Ruta "${route.name}" lista para compartir (.gpx).`
          : `Archivo GPX de "${route.name}" descargado para enviar por WhatsApp.`
      );
    } catch {
      onNotify?.('No se pudo exportar la ruta en formato GPX.');
    }
  };

  const handleImportGpxToPlannedRoutes = async (file: File) => {
    try {
      const xml = await file.text();
      const draft = parseGpxToPlannedRouteDraft(xml, file.name);
      await onSavePlannedRoute(draft, false);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'No se pudo importar el archivo GPX.');
    }
  };

  const refreshStatus = async () => {
    const st = await getVectorMapStatus();
    setVectorStatus(st);
  };

  useEffect(() => {
    void refreshStatus();
    const onUpdated = () => void refreshStatus();
    window.addEventListener('maxbike-vectormap-updated', onUpdated);
    return () => window.removeEventListener('maxbike-vectormap-updated', onUpdated);
  }, []);

  useEffect(() => {
    void getAllPhotoPinsLocal().then(setSavedPhotoPins);
  }, [savedRides.length]);

  const filteredPois = useMemo(() => {
    const q = poiSearch.trim().toLowerCase();
    return visiblePois.filter(
      (p) => !q || p.name.toLowerCase().includes(q) || p.categoryLabel.toLowerCase().includes(q)
    );
  }, [poiSearch, visiblePois]);

  const handleDownloadArgentina = async () => {
    if (downloadProgress || importProgress) return;
    if (offlineOnlyMode) {
      setErrorMsg('Desactivá "Solo Offline" para descargar el mapa nacional de Argentina.');
      return;
    }
    setErrorMsg(null);

    if (!isNativeAndroid) {
      setErrorMsg(
        'En navegador web podés recorrer el mapa vectorial online o importar un archivo .pmtiles con el botón inferior. La descarga directa en 1 toque funciona en el APK Android.'
      );
      return;
    }

    setDownloadProgress({
      status: 'downloading',
      fileName: 'argentina.pmtiles',
      bytesDownloaded: vectorStatus.partialBytes || 0,
      totalBytes: -1,
      percent: 0,
    });

    try {
      const res = await downloadArgentinaVectorMap(downloadUrl, (p) => {
        setDownloadProgress(p);
      });
      await refreshStatus();
      if (res.cancelled) {
        setErrorMsg('Descarga pausada. Podés reanudarla cuando quieras sin perder lo ya descargado.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error descargando el mapa nacional.';
      if (msg.includes('404')) {
        setErrorMsg(
          'El archivo argentina.pmtiles todavía se está generando en GitHub Actions (Release maps-argentina). Intentá nuevamente en unos minutos.'
        );
      } else {
        setErrorMsg(msg);
      }
      await refreshStatus();
    } finally {
      setDownloadProgress(null);
    }
  };

  const handleCancelDownload = async () => {
    await cancelArgentinaVectorMapDownload();
  };

  const handleImportFile = async (file: File) => {
    if (downloadProgress || importProgress) return;
    setErrorMsg(null);
    setImportProgress({ done: 0, total: file.size });
    try {
      await importLocalPMTilesFile(file, (done, total) => {
        setImportProgress({ done, total });
      });
      await refreshStatus();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo importar el archivo .pmtiles.');
    } finally {
      setImportProgress(null);
    }
  };

  const handleDeleteArchive = async () => {
    setErrorMsg(null);
    await deleteOfflineVectorMap();
    await refreshStatus();
  };

  const busy = !!downloadProgress || !!importProgress;

  const handleTriggerReturnToStart = async () => {
    if (!onReturnToStart || returningToStart) return;
    setReturningToStart(true);
    try {
      await onReturnToStart();
    } finally {
      setReturningToStart(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Live Ride Telemetry Bar (shown when GPS recording/paused while viewing Mapa) */}
      {trackerStatus !== 'idle' && (
        <div className="rounded-2xl border border-sky-500/40 bg-sky-50/90 dark:bg-sky-950/35 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums">
            <span className="inline-flex items-center gap-1.5 font-sans font-bold text-sky-900 dark:text-sky-100">
              <span
                className={`inline-block w-2 h-2 rounded-full ${
                  trackerStatus === 'recording' ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              {trackerStatus === 'recording' ? 'Recorrido en curso' : 'Recorrido en pausa'}
            </span>
            <span className="text-slate-700 dark:text-slate-200 font-bold">
              {liveSpeedKmh.toFixed(1)} km/h
            </span>
            <span aria-hidden="true" className="text-slate-400">·</span>
            <span className="text-sky-700 dark:text-sky-300 font-bold">
              {formatDistanceKm(liveDistanceMeters)} km
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!guideRoute && trackPoints.length >= 1 && onReturnToStart && (
              <button
                type="button"
                disabled={returningToStart || gpsLat === null}
                onClick={() => void handleTriggerReturnToStart()}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45 whitespace-nowrap"
              >
                {returningToStart ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Home className="w-3.5 h-3.5" />
                )}
                Volver al inicio
              </button>
            )}
            {onOpenOdometerFullscreen && (
              <button
                type="button"
                onClick={onOpenOdometerFullscreen}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Gauge className="w-4 h-4" />
                Odómetro pantalla completa
              </button>
            )}
          </div>
        </div>
      )}

      {/* Active Turn-by-Turn Guide Banner on Map Tab */}
      {guideRoute && guideStatus && (
        <div
          className={`flex items-center gap-2.5 rounded-2xl border px-4 py-2.5 text-xs ${
            guideStatus.isOffRoute
              ? 'border-rose-500/70 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
              : 'border-violet-500/40 bg-violet-50 dark:bg-violet-950/30 text-violet-900 dark:text-violet-100'
          }`}
        >
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
              guideStatus.isOffRoute
                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                : 'bg-violet-600 text-white'
            }`}
          >
            {guideStatus.isOffRoute ? (
              <AlertTriangle className="w-4 h-4" />
            ) : guideStatus.nextTurn ? (
              (() => {
                const dir: TurnDirection = guideStatus.nextTurn.direction;
                if (dir === 'left' || dir === 'slight_left' || dir === 'sharp_left') {
                  return <CornerUpLeft className="w-4 h-4" />;
                }
                if (dir === 'right' || dir === 'slight_right' || dir === 'sharp_right') {
                  return <CornerUpRight className="w-4 h-4" />;
                }
                if (dir === 'uturn' || dir === 'roundabout') {
                  return <RotateCcw className="w-4 h-4" />;
                }
                if (dir === 'arrive') {
                  return <Flag className="w-4 h-4" />;
                }
                return <ArrowUp className="w-4 h-4" />;
              })()
            ) : (
              <Navigation className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            {guideStatus.isOffRoute ? (
              <p className="font-bold truncate">
                Fuera de ruta ({guideStatus.offRouteMeters} m) · Volvé al trazo
              </p>
            ) : guideStatus.nextTurn ? (
              <p className="font-bold truncate">
                {guideStatus.nextTurn.distanceMeters >= 1000
                  ? `En ${(guideStatus.nextTurn.distanceMeters / 1000).toFixed(1)} km`
                  : guideStatus.nextTurn.distanceMeters <= 30
                    ? 'Ahora'
                    : `En ${Math.round(guideStatus.nextTurn.distanceMeters / 10) * 10} m`}{' '}
                · {guideStatus.nextTurn.instruction}
              </p>
            ) : (
              <p className="font-bold truncate">Guía: {guideRoute.name}</p>
            )}
            <p className="text-[11px] font-mono tabular-nums truncate opacity-85">
              {guideRoute.name} · Faltan {formatDistanceKm(guideStatus.remainingMeters)} km ({guideStatus.progressPct}%)
            </p>
          </div>
          <button
            type="button"
            onClick={onClearGuideRoute}
            aria-label="Quitar ruta guía"
            className="min-h-[32px] min-w-[32px] rounded-lg hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Map Workspace Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => onChangeLayerStyle('standard')}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors text-center leading-tight ${
                layerStyle === 'standard'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Calles y Comercios
            </button>
            <button
              type="button"
              onClick={() => onChangeLayerStyle('topo')}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors text-center leading-tight ${
                layerStyle === 'topo'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Rutas y Senderos
            </button>
          </div>

          <button
            type="button"
            onClick={handleTogglePlanner}
            className={`inline-flex items-center justify-center gap-2 min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold transition-colors text-center leading-tight ${
              plannerActive
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'border border-emerald-500/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/50'
            }`}
          >
            <Route className="w-4 h-4 shrink-0" />
            {plannerActive ? 'Planificando ruta (Activo)' : 'Planificar ruta'}
          </button>

          <button
            type="button"
            onClick={handleToggleMarkerMode}
            className={`inline-flex items-center justify-center gap-2 min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold transition-colors text-center leading-tight ${
              markerModeActive
                ? 'bg-amber-600 text-white shadow-sm'
                : 'border border-amber-500/60 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/50'
            }`}
          >
            <MapPin className="w-4 h-4 shrink-0" />
            {markerModeActive ? 'Marcando punto (Activo)' : 'Marcar punto'}
          </button>

          <button
            type="button"
            onClick={() => onToggleOfflineOnly(!offlineOnlyMode)}
            className={`inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap ${
              offlineOnlyMode
                ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <WifiOff className="w-4 h-4" />
            {offlineOnlyMode ? 'Solo Offline: Activo' : 'Probar Modo Offline'}
          </button>

          {savedRides.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => {
                  setShowSavedRides((s) => {
                    if (s) setHeatmapMode(false);
                    return !s;
                  });
                }}
                className={`inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap ${
                  showSavedRides && !heatmapMode
                    ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <MapPin className="w-4 h-4" />
                Mis recorridos ({savedRides.length})
              </button>

              <button
                type="button"
                onClick={() => {
                  setHeatmapMode((prev) => {
                    const next = !prev;
                    if (next) setShowSavedRides(true);
                    return next;
                  });
                }}
                className={`inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors whitespace-nowrap ${
                  heatmapMode
                    ? 'border-orange-500 bg-orange-500/15 text-orange-700 dark:text-orange-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Flame className="w-4 h-4 text-orange-500" />
                Mapa de calor
              </button>
            </>
          )}

          <input
            ref={gpxGuideInputRef}
            type="file"
            accept=".gpx,application/gpx+xml,application/xml,text/xml"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onImportGpxFile(f);
              e.target.value = '';
            }}
          />
          {guideRoute ? (
            <div className="inline-flex items-center gap-2 min-h-[40px] px-3 py-1.5 rounded-xl border border-violet-500/50 bg-violet-50 dark:bg-violet-950/30 text-violet-800 dark:text-violet-200 text-xs font-semibold">
              <Navigation className="w-3.5 h-3.5 shrink-0" />
              <span className="max-w-[160px] truncate">
                {guideRoute.name} ({formatDistanceKm(guideRoute.totalDistanceMeters)} km)
              </span>
              <button
                type="button"
                onClick={onClearGuideRoute}
                aria-label="Quitar ruta guía"
                className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => gpxGuideInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
              Seguir GPX
            </button>
          )}

          <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
            {(
              [
                { id: 'solid', label: 'Traza' },
                { id: 'speed', label: 'Velocidad' },
                { id: 'grade', label: 'Pendiente' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeTrackColorMode(opt.id)}
                className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  trackColorMode === opt.id
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsMapFullscreen(true)}
            className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 text-xs font-bold whitespace-nowrap shadow-xs"
          >
            <Maximize2 className="w-4 h-4" />
            Pantalla completa
          </button>
          <button
            type="button"
            onClick={() => setCenterTrigger((c) => c + 1)}
            disabled={gpsLat === null}
            className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
          >
            <Compass className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            Centrar GPS
          </button>
          <button
            type="button"
            onClick={() => setShowManagerMobile((s) => !s)}
            className="lg:hidden inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold whitespace-nowrap"
          >
            <Layers className="w-4 h-4" />
            {showManagerMobile ? 'Ocultar panel' : 'Mapa Nacional'}
          </button>
        </div>
      </div>

      {/* Main Split: Vector Map + Route Planner & National Offline Download */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 xl:col-span-8 space-y-3">
          {/* Interactive Route Planner Bar (directly above map when active) */}
          {plannerActive && (
            <div className="rounded-2xl border-2 border-emerald-500/60 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Route className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    {editingPlanId ? 'Editando ruta planificada' : 'Planificador de ruta en el mapa'}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Tocá el mapa para marcar los puntos (A = inicio, B = destino). Podés arrastrar cualquier pin para ajustar el camino.
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setIsMapFullscreen(true);
                      setFsSheetCollapsed(false);
                    }}
                    className="min-h-[34px] px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    Trazar en pantalla completa
                  </button>
                  <button
                    type="button"
                    onClick={handleTogglePlanner}
                    aria-label="Cerrar planificador"
                    className="min-h-[34px] min-w-[34px] rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Mode + Point Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
                  <button
                    type="button"
                    onClick={() => setPlanMode('bike')}
                    className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors text-center leading-tight ${
                      planMode === 'bike'
                        ? 'bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Por caminos (Bici)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlanMode('direct')}
                    className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors text-center leading-tight ${
                      planMode === 'direct'
                        ? 'bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Línea recta / Sendero
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {gpsLat !== null && gpsLng !== null && (
                    <button
                      type="button"
                      onClick={handleAddGpsAsWaypoint}
                      className="min-h-[34px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/40 inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <Compass className="w-3.5 h-3.5" />
                      + Mi GPS
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={planWaypoints.length === 0}
                    onClick={handleUndoWaypoint}
                    className="min-h-[34px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    Deshacer
                  </button>
                  <button
                    type="button"
                    disabled={planWaypoints.length < 2}
                    onClick={handleReverseWaypoints}
                    className="min-h-[34px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    Invertir
                  </button>
                  <button
                    type="button"
                    disabled={planWaypoints.length === 0}
                    onClick={handleClearPlanner}
                    className="min-h-[34px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-40 inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Limpiar
                  </button>
                </div>
              </div>

              {/* Live Route Telemetry + Save Controls */}
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                  <span>
                    {planWaypoints.length} {planWaypoints.length === 1 ? 'punto' : 'puntos'}
                  </span>
                  {planWaypoints.length >= 2 && (
                    <>
                      <span>·</span>
                      <span className="text-emerald-700 dark:text-emerald-400">
                        {formatDistanceKm(planDistanceM)} km
                      </span>
                      <span>·</span>
                      <span>~{planEstMin} min</span>
                      {planElevation && (
                        <>
                          <span>·</span>
                          <span className="text-amber-700 dark:text-amber-400 inline-flex items-center gap-1">
                            <Mountain className="w-3.5 h-3.5" />+{planElevation.gainM} m
                          </span>
                        </>
                      )}
                    </>
                  )}
                  {(planComputing || planEleLoading) && (
                    <span className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 font-sans">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      {planComputing ? 'Calculando...' : 'Perfil altitud...'}
                    </span>
                  )}
                </div>
                {planFallbackNotice && planWaypoints.length >= 2 && (
                  <span className="text-[11px] text-amber-700 dark:text-amber-300">
                    Sin señal para ruteo vial: trazado punto a punto
                  </span>
                )}
              </div>

              {/* Planned Route Elevation Profile Preview */}
              {planWaypoints.length >= 2 && planElevation && planElevation.samples.length >= 2 && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    <span className="font-sans font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1">
                      <Mountain className="w-3.5 h-3.5 text-emerald-500" />
                      Perfil de elevación estimado
                    </span>
                    <span>
                      +{planElevation.gainM} m / -{planElevation.lossM} m · {planElevation.minEleM}–{planElevation.maxEleM} msnm
                    </span>
                  </div>
                  {(() => {
                    const samples = planElevation.samples;
                    const maxDist = Math.max(0.01, samples[samples.length - 1].distKm);
                    const minE = planElevation.minEleM;
                    const spanE = Math.max(15, planElevation.maxEleM - minE);
                    const w = 480;
                    const h = 76;
                    const padX = 6;
                    const padY = 8;
                    const pts = samples.map((s) => {
                      const x = padX + (s.distKm / maxDist) * (w - padX * 2);
                      const y = h - padY - ((s.eleM - minE) / spanE) * (h - padY * 2);
                      return `${x.toFixed(1)},${y.toFixed(1)}`;
                    });
                    const area = `${padX},${h - padY} ${pts.join(' ')} ${(w - padX).toFixed(1)},${h - padY}`;
                    return (
                      <svg
                        viewBox={`0 0 ${w} ${h}`}
                        className="w-full h-20"
                        role="img"
                        aria-label="Perfil de elevación de la ruta planificada"
                      >
                        <defs>
                          <linearGradient id="planEleGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#10B981" stopOpacity="0.38" />
                            <stop offset="100%" stopColor="#10B981" stopOpacity="0.03" />
                          </linearGradient>
                        </defs>
                        <polygon points={area} fill="url(#planEleGrad)" />
                        <polyline
                          points={pts.join(' ')}
                          fill="none"
                          stroke="#10B981"
                          strokeWidth="2.4"
                          strokeLinejoin="round"
                          strokeLinecap="round"
                        />
                      </svg>
                    );
                  })()}
                </div>
              )}

              {planWaypoints.length >= 2 && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    type="text"
                    maxLength={120}
                    value={planName}
                    onChange={(e) => setPlanName(e.target.value)}
                    placeholder={`Nombre (ej. Vuelta al lago · ${formatDistanceKm(planDistanceM)} km)`}
                    className="flex-1 min-w-[200px] min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    disabled={planComputing || planSaving}
                    onClick={() => void handleConfirmSavePlan(false)}
                    className="min-h-[40px] px-3.5 rounded-xl border border-emerald-500 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Guardar ruta
                  </button>
                  <button
                    type="button"
                    disabled={planComputing || planSaving}
                    onClick={() => void handleConfirmSavePlan(true)}
                    className="min-h-[40px] px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-40 text-center leading-tight"
                  >
                    <Navigation className="w-3.5 h-3.5 shrink-0" />
                    Guardar y Seguir con GPS
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Personal Map Marker Placement Panel (#7) */}
          {markerModeActive && (
            <form
              onSubmit={(e) => void handleSaveNewMarker(e)}
              className="rounded-2xl border-2 border-amber-500/60 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    Nuevo marcador personal en el mapa
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Tocá el lugar exacto en el mapa o usá tu GPS actual para guardar agua, taller, pozo peligroso o mirador.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleToggleMarkerMode}
                  aria-label="Cerrar modo marcador"
                  className="min-h-[34px] min-w-[34px] rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3 py-2 text-xs">
                <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                  {pendingMarkerCoords
                    ? `Punto elegido: ${pendingMarkerCoords.lat.toFixed(5)}, ${pendingMarkerCoords.lng.toFixed(5)}`
                    : 'Tocá cualquier punto del mapa para fijar las coordenadas'}
                </span>
                {gpsLat !== null && gpsLng !== null && (
                  <button
                    type="button"
                    onClick={handleUseCurrentGpsForMarker}
                    className="min-h-[32px] px-2.5 rounded-lg border border-sky-500/50 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <Compass className="w-3.5 h-3.5" />
                    + Usar mi GPS
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(CUSTOM_MARKER_META) as CustomMapMarkerCategory[]).map((cat) => {
                  const meta = CUSTOM_MARKER_META[cat];
                  const active = markerCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setMarkerCategory(cat)}
                      className={`min-h-[34px] px-2.5 py-1 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                        active
                          ? 'border-slate-900 dark:border-white bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: meta.color }}
                      />
                      {meta.shortLabel}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  maxLength={80}
                  value={markerName}
                  onChange={(e) => setMarkerName(e.target.value)}
                  placeholder={`Nombre (ej. ${CUSTOM_MARKER_META[markerCategory].label})`}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                />
                <input
                  type="text"
                  maxLength={240}
                  value={markerNote}
                  onChange={(e) => setMarkerNote(e.target.value)}
                  placeholder="Nota breve opcional (ej. Abre 8 a 20h, agua fría)"
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleToggleMarkerMode}
                  className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={!pendingMarkerCoords || markerSaving}
                  className="min-h-[38px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40"
                >
                  <Save className="w-3.5 h-3.5" />
                  {markerSaving ? 'Guardando...' : 'Guardar marcador'}
                </button>
              </div>
            </form>
          )}

          {/* Selected Personal Marker Quick Detail Strip */}
          {selectedMarker && !markerModeActive && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 flex flex-wrap items-center justify-between gap-2 shadow-sm">
              <div className="min-w-0 flex items-start gap-2.5">
                <span
                  className="mt-0.5 w-3.5 h-3.5 rounded-full shrink-0"
                  style={{ backgroundColor: CUSTOM_MARKER_META[selectedMarker.category]?.color || '#D97706' }}
                />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {selectedMarker.name}{' '}
                    <span className="font-normal text-slate-500 dark:text-slate-400">
                      · {CUSTOM_MARKER_META[selectedMarker.category]?.label || 'Marcador'}
                    </span>
                  </p>
                  {selectedMarker.note && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{selectedMarker.note}</p>
                  )}
                  <p className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
                    {selectedMarker.lat.toFixed(5)}, {selectedMarker.lng.toFixed(5)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const idToDelete = selectedMarker.id;
                    setSelectedMarker(null);
                    void onDeleteCustomMarker(idToDelete);
                  }}
                  className="min-h-[34px] px-2.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Eliminar
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedMarker(null)}
                  aria-label="Cerrar detalle de marcador"
                  className="min-h-[34px] min-w-[34px] rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          <div
            className={
              isMapFullscreen
                ? 'fixed inset-0 z-[45] flex flex-col bg-slate-950'
                : 'rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2'
            }
          >
            {/* Floating Fullscreen Top Toolbar (leaves top-right clear for MapLibre zoom/compass controls) */}
            {isMapFullscreen && (
              <div className="pointer-events-none absolute top-[max(0.75rem,env(safe-area-inset-top))] left-3 right-14 z-20 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setIsMapFullscreen(false)}
                  className="pointer-events-auto inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300/80 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md text-xs font-bold text-slate-900 dark:text-white shadow-lg"
                >
                  <Minimize2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  Salir
                </button>

                <button
                  type="button"
                  onClick={handleTogglePlanner}
                  className={`pointer-events-auto inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold shadow-lg backdrop-blur-md transition-colors ${
                    plannerActive
                      ? 'bg-emerald-600 text-white border border-emerald-400/60'
                      : 'border border-slate-300/80 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  <Route className="w-4 h-4 shrink-0" />
                  {plannerActive ? 'Trazando ruta' : 'Trazar ruta'}
                </button>

                <button
                  type="button"
                  onClick={handleToggleMarkerMode}
                  className={`pointer-events-auto inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold shadow-lg backdrop-blur-md transition-colors ${
                    markerModeActive
                      ? 'bg-amber-600 text-white border border-amber-400/60'
                      : 'border border-slate-300/80 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  <MapPin className="w-4 h-4 shrink-0" />
                  {markerModeActive ? 'Marcando' : 'Marcar'}
                </button>

                <button
                  type="button"
                  onClick={() => onChangeLayerStyle(layerStyle === 'standard' ? 'topo' : 'standard')}
                  title="Cambiar estilo del mapa"
                  className="pointer-events-auto inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300/80 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md text-xs font-semibold text-slate-800 dark:text-slate-100 shadow-lg"
                >
                  <Layers className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  {layerStyle === 'standard' ? 'Calles' : 'Senderos'}
                </button>

                <button
                  type="button"
                  onClick={() => setCenterTrigger((c) => c + 1)}
                  disabled={gpsLat === null}
                  aria-label="Centrar en mi ubicación GPS"
                  title="Centrar GPS"
                  className="pointer-events-auto inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl border border-slate-300/80 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md text-sky-600 dark:text-sky-400 shadow-lg disabled:opacity-40"
                >
                  <Compass className="w-4 h-4" />
                </button>

                {trackerStatus !== 'idle' && onOpenOdometerFullscreen && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMapFullscreen(false);
                      onOpenOdometerFullscreen();
                    }}
                    className="pointer-events-auto inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl bg-sky-600 text-white border border-sky-400/60 text-xs font-bold font-mono tabular-nums shadow-lg"
                  >
                    <Gauge className="w-4 h-4 shrink-0" />
                    {liveSpeedKmh.toFixed(1)} km/h
                  </button>
                )}
              </div>
            )}

            <VectorOfflineMap
              layerStyle={layerStyle}
              offlineOnly={offlineOnlyMode}
              isDark={isDark}
              gpsLat={gpsLat}
              gpsLng={gpsLng}
              gpsAccuracyM={gpsAccuracyM}
              trackPoints={trackPoints}
              trackColorMode={trackColorMode}
              guideRoute={guideRoute}
              plannerActive={plannerActive}
              markerPlacementActive={markerModeActive}
              plannerWaypoints={planWaypoints}
              plannerRoutePoints={planRoutePoints}
              customMarkers={customMarkers}
              onSelectCustomMarker={(m) => {
                setSelectedMarker(m);
                setFlyToTarget({ lat: m.lat, lng: m.lng, zoom: 16, seq: Date.now() });
              }}
              onMapClick={handleMapClickUnified}
              onMovePlannerWaypoint={handleMovePlannerWaypoint}
              savedRides={showSavedRides ? savedRides : []}
              heatmapMode={heatmapMode}
              savedPhotoPins={showSavedRides && !heatmapMode ? savedPhotoPins : []}
              photos={photos}
              centerGpsTrigger={centerTrigger}
              poiFilter={poiFilter}
              flyToTarget={flyToTarget}
              onSelectPhoto={onSelectPhoto}
              onSelectSavedPhotoId={(photoId) => {
                void getPhotoByIdLocal(photoId).then((photo) => {
                  if (photo) onSelectPhoto(photo);
                });
              }}
              onViewChange={setMapView}
              onMapModeChange={setMapMode}
              onVisibleFeaturesChange={setVisiblePois}
              isFullscreen={isMapFullscreen}
              onToggleFullscreen={() => setIsMapFullscreen((prev) => !prev)}
              className={
                isMapFullscreen
                  ? 'flex-1 w-full h-full'
                  : 'h-[52vh] min-h-[420px] sm:h-[560px] lg:h-[660px] w-full'
              }
            />

            {/* Floating Fullscreen Bottom Dock: Route Planner / Marker Form / Selected Marker */}
            {isMapFullscreen && plannerActive && (
              <div className="pointer-events-none absolute inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-20 flex justify-center">
                <div className="pointer-events-auto w-full max-w-xl rounded-2xl border border-emerald-500/60 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-2xl p-3 space-y-2.5 max-h-[46vh] overflow-y-auto">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex flex-wrap items-center gap-1.5 text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                      <span className="inline-flex items-center gap-1 font-sans text-emerald-700 dark:text-emerald-400">
                        <Route className="w-3.5 h-3.5 shrink-0" />
                        {planWaypoints.length} {planWaypoints.length === 1 ? 'pto' : 'pts'}
                      </span>
                      {planWaypoints.length >= 2 && (
                        <>
                          <span>·</span>
                          <span>{formatDistanceKm(planDistanceM)} km</span>
                          <span>·</span>
                          <span>~{planEstMin}m</span>
                          {planElevation && (
                            <>
                              <span>·</span>
                              <span className="text-amber-600 dark:text-amber-400">+{planElevation.gainM}m</span>
                            </>
                          )}
                        </>
                      )}
                      {planWaypoints.length === 0 && (
                        <span className="font-sans font-medium text-slate-500 dark:text-slate-400">
                          Tocá el mapa para marcar inicio y destino
                        </span>
                      )}
                      {(planComputing || planEleLoading) && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-500" />
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setFsSheetCollapsed((c) => !c)}
                        aria-label={fsSheetCollapsed ? 'Mostrar controles' : 'Minimizar controles'}
                        className="min-h-[34px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1"
                      >
                        {fsSheetCollapsed ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={handleTogglePlanner}
                        aria-label="Cerrar planificador"
                        className="min-h-[34px] min-w-[34px] rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {!fsSheetCollapsed && (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5">
                          <button
                            type="button"
                            onClick={() => setPlanMode('bike')}
                            className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                              planMode === 'bike'
                                ? 'bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 shadow-sm'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            Caminos (Bici)
                          </button>
                          <button
                            type="button"
                            onClick={() => setPlanMode('direct')}
                            className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                              planMode === 'direct'
                                ? 'bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 shadow-sm'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            Recta / Sendero
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-1">
                          {gpsLat !== null && gpsLng !== null && (
                            <button
                              type="button"
                              onClick={handleAddGpsAsWaypoint}
                              className="min-h-[32px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-sky-700 dark:text-sky-300 inline-flex items-center gap-1"
                            >
                              <Compass className="w-3.5 h-3.5" />
                              +GPS
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={planWaypoints.length === 0}
                            onClick={handleUndoWaypoint}
                            className="min-h-[32px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 inline-flex items-center gap-1"
                          >
                            <Undo2 className="w-3.5 h-3.5" />
                            Deshacer
                          </button>
                          <button
                            type="button"
                            disabled={planWaypoints.length < 2}
                            onClick={handleReverseWaypoints}
                            aria-label="Invertir ruta"
                            className="min-h-[32px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 inline-flex items-center gap-1"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={planWaypoints.length === 0}
                            onClick={handleClearPlanner}
                            aria-label="Limpiar puntos"
                            className="min-h-[32px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-rose-600 dark:text-rose-400 disabled:opacity-40 inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {planWaypoints.length >= 2 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-200/80 dark:border-slate-800">
                          <input
                            type="text"
                            maxLength={120}
                            value={planName}
                            onChange={(e) => setPlanName(e.target.value)}
                            placeholder={`Nombre de la ruta (${formatDistanceKm(planDistanceM)} km)`}
                            className="flex-1 min-w-[160px] min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                          />
                          <button
                            type="button"
                            disabled={planComputing || planSaving}
                            onClick={() => void handleConfirmSavePlan(false)}
                            className="min-h-[38px] px-3 rounded-xl border border-emerald-500 text-emerald-700 dark:text-emerald-300 text-xs font-bold inline-flex items-center gap-1 disabled:opacity-40"
                          >
                            <Save className="w-3.5 h-3.5" />
                            Guardar
                          </button>
                          <button
                            type="button"
                            disabled={planComputing || planSaving}
                            onClick={() => {
                              void handleConfirmSavePlan(true).then(() => setIsMapFullscreen(false));
                            }}
                            className="min-h-[38px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 disabled:opacity-40"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            Seguir GPS
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}

            {isMapFullscreen && markerModeActive && (
              <div className="pointer-events-none absolute inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-20 flex justify-center">
                <form
                  onSubmit={(e) => void handleSaveNewMarker(e)}
                  className="pointer-events-auto w-full max-w-xl rounded-2xl border border-amber-500/60 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-2xl p-3 space-y-2.5 max-h-[50vh] overflow-y-auto"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {pendingMarkerCoords
                        ? `Punto: ${pendingMarkerCoords.lat.toFixed(5)}, ${pendingMarkerCoords.lng.toFixed(5)}`
                        : 'Tocá el mapa para ubicar el marcador'}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {gpsLat !== null && gpsLng !== null && (
                        <button
                          type="button"
                          onClick={handleUseCurrentGpsForMarker}
                          className="min-h-[30px] px-2 rounded-lg border border-sky-500/50 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <Compass className="w-3.5 h-3.5" />
                          +GPS
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleToggleMarkerMode}
                        aria-label="Cerrar modo marcador"
                        className="min-h-[30px] min-w-[30px] rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {(Object.keys(CUSTOM_MARKER_META) as CustomMapMarkerCategory[]).map((cat) => {
                      const meta = CUSTOM_MARKER_META[cat];
                      const active = markerCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setMarkerCategory(cat)}
                          className={`min-h-[30px] px-2 py-0.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 ${
                            active
                              ? 'border-slate-900 dark:border-white bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: meta.color }} />
                          {meta.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      type="text"
                      maxLength={80}
                      value={markerName}
                      onChange={(e) => setMarkerName(e.target.value)}
                      placeholder={`Nombre (ej. ${CUSTOM_MARKER_META[markerCategory].label})`}
                      className="flex-1 min-w-[150px] min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={!pendingMarkerCoords || markerSaving}
                      className="min-h-[38px] px-3.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40"
                    >
                      <Save className="w-3.5 h-3.5" />
                      Guardar
                    </button>
                  </div>
                </form>
              </div>
            )}

            {isMapFullscreen && selectedMarker && !markerModeActive && !plannerActive && (
              <div className="pointer-events-none absolute inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-20 flex justify-center">
                <div className="pointer-events-auto w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-2xl">
                  <div className="min-w-0 flex items-center gap-2">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: CUSTOM_MARKER_META[selectedMarker.category]?.color || '#D97706' }}
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{selectedMarker.name}</p>
                      {selectedMarker.note && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-300 truncate">{selectedMarker.note}</p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedMarker(null)}
                    aria-label="Cerrar detalle"
                    className="min-h-[32px] min-w-[32px] rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {!isMapFullscreen && (
              <div className="px-3 pt-2.5 pb-1 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-mono tabular-nums">
                  {gpsLat !== null && gpsLng !== null
                    ? `GPS ${gpsLat.toFixed(5)}, ${gpsLng.toFixed(5)} · ±${gpsAccuracyM ?? '--'} m · Zoom ${mapView.zoom}`
                    : `Vista ${mapView.lat.toFixed(3)}, ${mapView.lng.toFixed(3)} · Zoom ${mapView.zoom}`}
                </span>
                <span className="font-mono tabular-nums">
                  {mapMode === 'offline-vector'
                    ? `Vector Offline · Argentina (${formatBytes(vectorStatus.sizeBytes)})`
                    : mapMode === 'online-vector'
                      ? 'Vector Online (OpenFreeMap)'
                      : 'Sin conexión ni mapa local'}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Right Side Controls */}
        <div className={`lg:col-span-5 xl:col-span-4 space-y-4 ${showManagerMobile ? 'block' : 'hidden lg:block'}`}>
          {/* Saved Planned Routes Card */}
          <div className="rounded-2xl border border-emerald-500/35 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Route className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  Mis rutas planificadas ({plannedRoutes.length})
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Armá recorridos en el mapa, importá GPX de amigos o compartilos por WhatsApp. Se respaldan en tu cuenta de Google.
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <input
                  ref={gpxImportPlanInputRef}
                  type="file"
                  accept=".gpx,application/gpx+xml,application/xml,text/xml"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleImportGpxToPlannedRoutes(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => gpxImportPlanInputRef.current?.click()}
                  title="Importar archivo GPX de un amigo a tu lista"
                  className="min-h-[34px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  GPX
                </button>
                {!plannerActive && (
                  <button
                    type="button"
                    onClick={() => setPlannerActive(true)}
                    className="min-h-[34px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold whitespace-nowrap"
                  >
                    + Nueva
                  </button>
                )}
              </div>
            </div>

            {plannedRoutes.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-3.5 text-center space-y-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Todavía no guardaste rutas planificadas.
                </p>
                {!plannerActive && (
                  <button
                    type="button"
                    onClick={() => setPlannerActive(true)}
                    className="min-h-[36px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Route className="w-3.5 h-3.5" />
                    Planificar mi primera ruta
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
                {plannedRoutes.map((route) => {
                  const isActiveGuide = guideRoute?.id === `guide_plan_${route.id}`;
                  return (
                    <div
                      key={route.id}
                      className={`rounded-xl border p-3 space-y-2 ${
                        isActiveGuide
                          ? 'border-violet-500/70 bg-violet-50/60 dark:bg-violet-950/25'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {route.name}
                          </p>
                          <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {formatDistanceKm(route.totalDistanceMeters)} km · ~{route.estimatedMinutes} min
                            {route.elevationGainM ? ` · +${route.elevationGainM} m` : ''} ·{' '}
                            {route.mode === 'bike' ? 'Por caminos' : 'Directa'}
                          </p>
                        </div>
                        {route.synced && (
                          <span title="Respaldada en tu cuenta de Google" className="text-emerald-600 dark:text-emerald-400 shrink-0">
                            <Cloud className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onFollowPlannedRoute(route)}
                          className="flex-1 min-h-[34px] px-2.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          <Navigation className="w-3.5 h-3.5" />
                          {isActiveGuide ? 'Siguiendo' : 'Seguir con GPS'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSharePlannedRoute(route)}
                          aria-label={`Compartir ${route.name} en GPX`}
                          title="Compartir por WhatsApp / Exportar GPX"
                          className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 inline-flex items-center gap-1"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          GPX
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEditSavedPlan(route)}
                          aria-label={`Editar ${route.name}`}
                          title="Ver / Editar puntos en el mapa"
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeletePlannedRoute(route.id)}
                          aria-label={`Eliminar ${route.name}`}
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:border-rose-300"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Personal Map Markers Card (#7) */}
          <div className="rounded-2xl border border-amber-500/35 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  Mis marcadores ({customMarkers.length})
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Puntos propios de agua, bicicleterías, alertas o paradas. Se ven también en el odómetro y se guardan en Google.
                </p>
              </div>
              {!markerModeActive && (
                <button
                  type="button"
                  onClick={handleToggleMarkerMode}
                  className="min-h-[34px] px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold whitespace-nowrap shrink-0"
                >
                  + Marcar
                </button>
              )}
            </div>

            {customMarkers.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-3.5 text-center">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Todavía no guardaste puntos personales en tu mapa.
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
                {customMarkers.map((m) => {
                  const meta = CUSTOM_MARKER_META[m.category] || CUSTOM_MARKER_META.rest;
                  return (
                    <div
                      key={m.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 p-2.5 flex items-start justify-between gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMarker(m);
                          setFlyToTarget({ lat: m.lat, lng: m.lng, zoom: 16, seq: Date.now() });
                        }}
                        className="min-w-0 flex-1 text-left flex items-start gap-2"
                      >
                        <span
                          className="mt-1 w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: meta.color }}
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {m.name}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {meta.shortLabel}
                            {m.note ? ` · ${m.note}` : ''}
                          </p>
                        </div>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        {m.synced && (
                          <span title="Respaldado en Google" className="text-emerald-600 dark:text-emerald-400">
                            <Cloud className="w-3.5 h-3.5" />
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (selectedMarker?.id === m.id) setSelectedMarker(null);
                            void onDeleteCustomMarker(m.id);
                          }}
                          aria-label={`Eliminar marcador ${m.name}`}
                          className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:border-rose-300"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* National Vector Map Card */}
          <div className="rounded-2xl border border-sky-500/35 bg-white dark:bg-slate-900 p-5 space-y-3.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Mapa Vectorial Nacional — Argentina
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Un único paquete vectorial con todas las rutas, calles, avenidas, alturas, barrios, pueblos y comercios (bicicleterías, estaciones, almacenes) de todo el país sin internet.
                </p>
              </div>
              <Globe className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
            </div>

            {/* Status Summary */}
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3 text-xs space-y-1.5">
              {vectorStatus.available ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    Argentina Vectorial Offline listo
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-100">
                    {formatBytes(vectorStatus.sizeBytes)}
                  </span>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    Estado: Solo lectura online
                  </span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    ~750–950 MB offline
                  </span>
                </div>
              )}

              {vectorStatus.partialBytes > 0 && !vectorStatus.available && !downloadProgress && (
                <p className="text-[11px] font-mono tabular-nums text-amber-600 dark:text-amber-400">
                  Descarga parcial guardada: {formatBytes(vectorStatus.partialBytes)} (lista para reanudar)
                </p>
              )}
            </div>

            {/* Active Download or Import Progress */}
            {downloadProgress && (
              <div className="rounded-xl border border-sky-500/40 bg-sky-50 dark:bg-sky-950/30 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-sky-900 dark:text-sky-200">
                    Descargando Argentina Vectorial...
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleCancelDownload()}
                    className="min-h-[32px] px-2.5 rounded-lg bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 inline-flex items-center gap-1 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                    Pausar
                  </button>
                </div>
                <div className="w-full h-2 rounded-full bg-sky-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-sky-600 transition-all duration-150"
                    style={{ width: `${Math.min(100, downloadProgress.percent)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-sky-800 dark:text-sky-300">
                  <span>
                    {formatBytes(downloadProgress.bytesDownloaded)}
                    {downloadProgress.totalBytes > 0 ? ` / ${formatBytes(downloadProgress.totalBytes)}` : ''}
                  </span>
                  <span>{downloadProgress.percent}%</span>
                </div>
              </div>
            )}

            {importProgress && (
              <div className="rounded-xl border border-orange-500/40 bg-orange-50 dark:bg-orange-950/30 p-3.5 space-y-2">
                <p className="text-xs font-bold text-orange-900 dark:text-orange-200">
                  Importando archivo .pmtiles al almacenamiento interno...
                </p>
                <div className="w-full h-2 rounded-full bg-orange-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-orange-600 transition-all duration-150"
                    style={{
                      width: `${Math.min(100, Math.round((importProgress.done / Math.max(1, importProgress.total)) * 100))}%`,
                    }}
                  />
                </div>
                <p className="text-[11px] font-mono tabular-nums text-orange-800 dark:text-orange-300">
                  {formatBytes(importProgress.done)} / {formatBytes(importProgress.total)}
                </p>
              </div>
            )}

            {errorMsg && (
              <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-200">
                {errorMsg}
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept=".pmtiles,application/octet-stream"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleImportFile(file);
                e.target.value = '';
              }}
            />

            {/* Primary Actions */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => void handleDownloadArgentina()}
                disabled={busy}
                className="w-full min-h-[44px] rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-40"
              >
                <Download className="w-4 h-4" />
                {vectorStatus.available
                  ? 'Actualizar Mapa Nacional (Argentina)'
                  : vectorStatus.partialBytes > 0
                    ? 'Reanudar descarga de Argentina'
                    : 'Descargar toda Argentina Vectorial'}
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={busy}
                  className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5 disabled:opacity-40"
                >
                  <FolderOpen className="w-4 h-4 text-orange-500" />
                  Importar .pmtiles local
                </button>

                {vectorStatus.available && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteArchive()}
                    disabled={busy}
                    aria-label="Eliminar mapa nacional offline"
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:border-rose-300 dark:hover:border-rose-800 disabled:opacity-40"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowSourceConfig((s) => !s)}
                  aria-label="Configurar URL del paquete vectorial"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  <Settings2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {showSourceConfig && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Origen de descarga (.pmtiles)
                </label>
                <input
                  type="url"
                  value={downloadUrl}
                  onChange={(e) => setDownloadUrl(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
            )}
          </div>

          {/* Offline POI Finder Card */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3.5">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Comercios y servicios en zona (Offline)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Acercá el mapa a una ciudad o pueblo (`Zoom 13+`) para resaltar bicicleterías, estaciones, almacenes o puntos de agua desde el mapa vectorial.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-1.5">
              {POI_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setPoiFilter(cat.id)}
                  className={`min-h-[36px] px-2.5 py-1.5 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 transition-colors ${
                    poiFilter === cat.id
                      ? 'border-orange-500 bg-orange-500/15 text-orange-700 dark:text-orange-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {cat.icon}
                  <span className="truncate">{cat.label}</span>
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={poiSearch}
                onChange={(e) => setPoiSearch(e.target.value)}
                placeholder="Buscar comercio o lugar visible..."
                className="w-full min-h-[40px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div className="max-h-[240px] overflow-y-auto space-y-1.5 pr-1">
              {filteredPois.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                  {mapView.zoom < 13
                    ? 'Hacé zoom en una localidad o ruta para listar comercios y servicios cercanos.'
                    : 'No hay puntos de esta categoría en el recuadro visible.'}
                </p>
              ) : (
                filteredPois.map((hit) => (
                  <button
                    key={hit.id}
                    type="button"
                    onClick={() =>
                      setFlyToTarget({
                        lat: hit.lat,
                        lng: hit.lng,
                        zoom: Math.max(mapView.zoom, 16.5),
                        seq: Date.now(),
                      })
                    }
                    className="w-full text-left rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 hover:border-orange-400 dark:hover:border-orange-600 transition-colors flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{hit.name}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{hit.categoryLabel}</p>
                    </div>
                    <MapPin className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
