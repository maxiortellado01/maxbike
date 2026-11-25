import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  Bike,
  CheckCircle2,
  Compass,
  Download,
  Droplets,
  FolderOpen,
  Fuel,
  Globe,
  Layers,
  MapPin,
  Search,
  Settings2,
  ShoppingBag,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { ARGENTINA_NATIONAL_CENTER } from '../data/argentinaRegions';
import { formatBytes } from '../services/geoMath';
import { getAllPhotoPinsLocal, getPhotoByIdLocal, type PhotoPinMeta } from '../services/offlineDb';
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
import type { MapLayerStyle, Ride, RidePhoto, TrackPoint } from '../types/ride';
import { VectorOfflineMap, type VectorMapFeatureHit } from './VectorOfflineMap';

interface OfflineMapViewProps {
  isDark: boolean;
  gpsLat: number | null;
  gpsLng: number | null;
  gpsAccuracyM: number | null;
  trackPoints: TrackPoint[];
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
  trackPoints,
  savedRides = [],
  photos,
  offlineOnlyMode,
  onToggleOfflineOnly,
  layerStyle,
  onChangeLayerStyle,
  onSelectPhoto,
}) => {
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
  const [savedPhotoPins, setSavedPhotoPins] = useState<PhotoPinMeta[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isNativeAndroid = Capacitor.isNativePlatform();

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

  return (
    <div className="space-y-5">
      {/* Map Workspace Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => onChangeLayerStyle('standard')}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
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
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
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
            <button
              type="button"
              onClick={() => setShowSavedRides((s) => !s)}
              className={`inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap ${
                showSavedRides
                  ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <MapPin className="w-4 h-4" />
              Mis recorridos ({savedRides.length})
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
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

      {/* Main Split: Vector Map + National Offline Download & POI Finder */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 xl:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2">
          <VectorOfflineMap
            layerStyle={layerStyle}
            offlineOnly={offlineOnlyMode}
            isDark={isDark}
            gpsLat={gpsLat}
            gpsLng={gpsLng}
            gpsAccuracyM={gpsAccuracyM}
            trackPoints={trackPoints}
            savedRides={showSavedRides ? savedRides : []}
            savedPhotoPins={showSavedRides ? savedPhotoPins : []}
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
            className="h-[420px] sm:h-[520px] lg:h-[640px] w-full"
          />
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
        </div>

        {/* Right Side Controls */}
        <div className={`lg:col-span-5 xl:col-span-4 space-y-4 ${showManagerMobile ? 'block' : 'hidden lg:block'}`}>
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
