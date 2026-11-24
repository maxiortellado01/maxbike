import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  Download,
  HardDrive,
  Layers,
  MapPin,
  Search,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { ARGENTINA_REGIONS, buildLocalGpsRegion } from '../data/argentinaRegions';
import { formatBytes } from '../services/geoMath';
import { deleteTilesForRegion, estimateStorageQuota, getAllRegionMeta } from '../services/offlineDb';
import { countTilesForRegion, downloadRegionTiles } from '../services/tileDownloader';
import type {
  ArgentinaRegionDef,
  DownloadedRegionMeta,
  MapLayerStyle,
  RidePhoto,
  TrackPoint,
} from '../types/ride';
import { LeafletOfflineMap } from './LeafletOfflineMap';

interface OfflineMapViewProps {
  isDark: boolean;
  gpsLat: number | null;
  gpsLng: number | null;
  gpsAccuracyM: number | null;
  trackPoints: TrackPoint[];
  photos: RidePhoto[];
  offlineOnlyMode: boolean;
  onToggleOfflineOnly: (next: boolean) => void;
  layerStyle: MapLayerStyle;
  onChangeLayerStyle: (style: MapLayerStyle) => void;
  onSelectPhoto: (photo: RidePhoto) => void;
}

export const OfflineMapView: React.FC<OfflineMapViewProps> = ({
  isDark,
  gpsLat,
  gpsLng,
  gpsAccuracyM,
  trackPoints,
  photos,
  offlineOnlyMode,
  onToggleOfflineOnly,
  layerStyle,
  onChangeLayerStyle,
  onSelectPhoto,
}) => {
  const [downloadedMeta, setDownloadedMeta] = useState<Record<string, DownloadedRegionMeta>>({});
  const [storageStats, setStorageStats] = useState({ usageBytes: 0, quotaBytes: 0 });
  const [searchQuery, setSearchQuery] = useState('');
  const [activeDownload, setActiveDownload] = useState<{
    regionId: string;
    name: string;
    done: number;
    total: number;
    bytes: number;
  } | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [centerTrigger, setCenterTrigger] = useState(0);
  const [showManagerMobile, setShowManagerMobile] = useState(true);

  const abortControllerRef = useRef<AbortController | null>(null);

  const refreshDownloadedState = async () => {
    const [metas, quota] = await Promise.all([getAllRegionMeta(), estimateStorageQuota()]);
    const map: Record<string, DownloadedRegionMeta> = {};
    for (const m of metas) {
      map[m.regionId] = m;
    }
    setDownloadedMeta(map);
    setStorageStats(quota);
  };

  useEffect(() => {
    void refreshDownloadedState();
  }, []);

  const localGpsRegion = useMemo(() => {
    if (gpsLat === null || gpsLng === null) return null;
    return buildLocalGpsRegion(gpsLat, gpsLng);
  }, [gpsLat, gpsLng]);

  const nationalRegion = ARGENTINA_REGIONS[0];
  const provinceRegions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ARGENTINA_REGIONS.filter(
      (r) => r.category === 'province' && (!q || r.name.toLowerCase().includes(q) || r.subtitle.toLowerCase().includes(q))
    );
  }, [searchQuery]);

  const handleStartDownload = async (region: ArgentinaRegionDef) => {
    if (activeDownload) return;
    if (offlineOnlyMode) {
      setDownloadError('Desactivá el Modo Solo Offline para descargar nuevos paquetes de mapas.');
      return;
    }
    setDownloadError(null);
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const estimatedTotal = countTilesForRegion(region);

    setActiveDownload({
      regionId: region.id,
      name: region.name,
      done: 0,
      total: estimatedTotal,
      bytes: 0,
    });

    try {
      await downloadRegionTiles(
        region,
        layerStyle,
        (done, total, bytes) => {
          setActiveDownload({
            regionId: region.id,
            name: region.name,
            done,
            total,
            bytes,
          });
        },
        controller.signal
      );
      await refreshDownloadedState();
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setDownloadError('No se pudieron descargar algunos mosaicos. Verificá tu conexión.');
      }
    } finally {
      abortControllerRef.current = null;
      setActiveDownload(null);
    }
  };

  const handleCancelDownload = () => {
    abortControllerRef.current?.abort();
  };

  const handleDeleteRegion = async (regionId: string) => {
    await deleteTilesForRegion(regionId);
    await refreshDownloadedState();
  };

  const totalDownloadedTiles = Object.values(downloadedMeta).reduce((acc, m) => acc + m.tileCount, 0);
  const totalDownloadedBytes = Object.values(downloadedMeta).reduce((acc, m) => acc + m.sizeBytes, 0);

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
              Vial (OSM)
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
              Topográfico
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
            {showManagerMobile ? 'Ocultar descargas' : 'Mapas Argentina'}
          </button>
        </div>
      </div>

      {/* Main Split: Interactive Map + Argentina Offline Downloader */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 xl:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2">
          <LeafletOfflineMap
            layerStyle={layerStyle}
            offlineOnly={offlineOnlyMode}
            isDark={isDark}
            gpsLat={gpsLat}
            gpsLng={gpsLng}
            gpsAccuracyM={gpsAccuracyM}
            trackPoints={trackPoints}
            photos={photos}
            centerGpsTrigger={centerTrigger}
            onSelectPhoto={onSelectPhoto}
            className="h-[420px] sm:h-[520px] lg:h-[620px] w-full"
          />
          <div className="px-3 pt-2.5 pb-1 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              {gpsLat !== null && gpsLng !== null
                ? `GPS ${gpsLat.toFixed(5)}, ${gpsLng.toFixed(5)} · Precisión ±${gpsAccuracyM ?? '--'} m`
                : 'Esperando señal GPS · Mostrando República Argentina'}
            </span>
            <span>
              {Object.keys(downloadedMeta).length} regiones guardadas · {formatBytes(totalDownloadedBytes)} en caché
            </span>
          </div>
        </div>

        {/* Argentina Offline Packs Panel */}
        <div className={`lg:col-span-5 xl:col-span-4 space-y-4 ${showManagerMobile ? 'block' : 'hidden lg:block'}`}>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">Mapas Offline de Argentina</h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Descargá la base nacional y las provincias que recorrés para navegar solo con GPS.
                </p>
              </div>
              <HardDrive className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
            </div>

            {/* Storage Usage */}
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3 text-xs space-y-1.5">
              <div className="flex items-center justify-between text-slate-700 dark:text-slate-200 font-medium">
                <span>Espacio en caché de mapas</span>
                <span className="font-mono tabular-nums">
                  {formatBytes(totalDownloadedBytes)} ({totalDownloadedTiles} mosaicos)
                </span>
              </div>
              {storageStats.quotaBytes > 0 && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  Uso total navegador: {formatBytes(storageStats.usageBytes)} / {formatBytes(storageStats.quotaBytes)}
                </p>
              )}
            </div>

            {/* Active Download Progress */}
            {activeDownload && (
              <div className="rounded-xl border border-sky-500/40 bg-sky-50 dark:bg-sky-950/30 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-sky-900 dark:text-sky-200 truncate">
                    Descargando: {activeDownload.name}
                  </span>
                  <button
                    type="button"
                    onClick={handleCancelDownload}
                    className="min-h-[32px] px-2.5 rounded-lg bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 inline-flex items-center gap-1"
                  >
                    <X className="w-3.5 h-3.5" />
                    Cancelar
                  </button>
                </div>
                <div className="w-full h-2 rounded-full bg-sky-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-sky-600 transition-all duration-150"
                    style={{
                      width: `${Math.min(100, Math.round((activeDownload.done / Math.max(1, activeDownload.total)) * 100))}%`,
                    }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-sky-800 dark:text-sky-300">
                  <span>
                    {activeDownload.done} / {activeDownload.total} mosaicos
                  </span>
                  <span>{formatBytes(activeDownload.bytes)}</span>
                </div>
              </div>
            )}

            {downloadError && (
              <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-200">
                {downloadError}
              </div>
            )}

            {/* National Base Pack */}
            <RegionRow
              region={nationalRegion}
              meta={downloadedMeta[nationalRegion.id]}
              disabled={!!activeDownload}
              highlighted
              onDownload={() => void handleStartDownload(nationalRegion)}
              onDelete={() => void handleDeleteRegion(nationalRegion.id)}
            />

            {/* Local Current GPS HD Pack */}
            {localGpsRegion && (
              <RegionRow
                region={localGpsRegion}
                meta={downloadedMeta[localGpsRegion.id]}
                disabled={!!activeDownload}
                icon={<MapPin className="w-4 h-4 text-orange-500" />}
                onDownload={() => void handleStartDownload(localGpsRegion)}
                onDelete={() => void handleDeleteRegion(localGpsRegion.id)}
              />
            )}

            {/* Province Search */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar provincia (ej. Córdoba, Mendoza, Bariloche)..."
                className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            {/* Provinces Scrollable List */}
            <div className="max-h-[340px] overflow-y-auto space-y-2.5 pr-1">
              {provinceRegions.map((region) => (
                <RegionRow
                  key={region.id}
                  region={region}
                  meta={downloadedMeta[region.id]}
                  disabled={!!activeDownload}
                  onDownload={() => void handleStartDownload(region)}
                  onDelete={() => void handleDeleteRegion(region.id)}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface RegionRowProps {
  region: ArgentinaRegionDef;
  meta?: DownloadedRegionMeta;
  disabled: boolean;
  highlighted?: boolean;
  icon?: React.ReactNode;
  onDownload: () => void;
  onDelete: () => void;
}

const RegionRow: React.FC<RegionRowProps> = ({
  region,
  meta,
  disabled,
  highlighted,
  icon,
  onDownload,
  onDelete,
}) => {
  const tileEst = useMemo(() => countTilesForRegion(region), [region]);

  return (
    <div
      className={`rounded-xl border p-3 flex items-center justify-between gap-3 ${
        highlighted
          ? 'border-sky-500/40 bg-sky-50/70 dark:bg-sky-950/25'
          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
      }`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          {icon}
          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{region.name}</p>
        </div>
        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">{region.subtitle}</p>
        <div className="mt-1 flex items-center gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
          {meta ? (
            <>
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Listo offline
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatBytes(meta.sizeBytes)}</span>
            </>
          ) : (
            <span>~{tileEst} mosaicos</span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {meta ? (
          <button
            type="button"
            onClick={onDelete}
            disabled={disabled}
            aria-label={`Eliminar mapa ${region.name}`}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:border-rose-300 dark:hover:border-rose-800 transition-colors disabled:opacity-40"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onDownload}
            disabled={disabled}
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-sky-600 text-white text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Descargar
          </button>
        )}
      </div>
    </div>
  );
};
