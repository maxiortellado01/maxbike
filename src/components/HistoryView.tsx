import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Cloud,
  CloudOff,
  Download,
  MapPin,
  Search,
  Trash2,
} from 'lucide-react';
import { buildGPX, buildKML, formatDistanceKm, formatDuration, triggerFileDownload } from '../services/geoMath';
import { compressPhotoToDataUrl } from '../services/imageUtils';
import { getPhotosForRideLocal, savePhotoLocal } from '../services/offlineDb';
import type { MapLayerStyle, Ride, RidePhoto, TrackPoint } from '../types/ride';
import { AltitudeChart } from './AltitudeChart';
import { LeafletOfflineMap } from './LeafletOfflineMap';

interface HistoryViewProps {
  rides: Ride[];
  isSignedIn: boolean;
  userId: string | null;
  isSyncing: boolean;
  onSyncAll: () => void;
  onDeleteRide: (rideId: string) => Promise<void>;
  onPhotoAddedToRide: (ride: Ride, photo: RidePhoto) => Promise<void>;
  isDark: boolean;
  offlineOnlyMode: boolean;
  layerStyle: MapLayerStyle;
  onSelectPhoto: (photo: RidePhoto) => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  rides,
  isSignedIn,
  userId,
  isSyncing,
  onSyncAll,
  onDeleteRide,
  onPhotoAddedToRide,
  isDark,
  offlineOnlyMode,
  layerStyle,
  onSelectPhoto,
}) => {
  const [search, setSearch] = useState('');
  const [selectedRideId, setSelectedRideId] = useState<string | null>(rides[0]?.id ?? null);
  const [ridePhotos, setRidePhotos] = useState<RidePhoto[]>([]);
  const [hoverPoint, setHoverPoint] = useState<TrackPoint | null>(null);
  const [fitTrigger, setFitTrigger] = useState(0);
  const addPhotoInputRef = useRef<HTMLInputElement | null>(null);

  const filteredRides = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rides.filter(
      (r) => !q || r.title.toLowerCase().includes(q) || r.region.toLowerCase().includes(q)
    );
  }, [rides, search]);

  const selectedRide = useMemo(
    () => rides.find((r) => r.id === selectedRideId) || filteredRides[0] || null,
    [filteredRides, rides, selectedRideId]
  );

  useEffect(() => {
    if (!selectedRide) {
      setRidePhotos([]);
      return;
    }
    setFitTrigger((n) => n + 1);
    void getPhotosForRideLocal(selectedRide.id).then(setRidePhotos);
  }, [selectedRide?.id]);

  const handleExportGPX = () => {
    if (!selectedRide) return;
    const xml = buildGPX(selectedRide, ridePhotos);
    const slug = selectedRide.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'ruta';
    triggerFileDownload(`${slug}.gpx`, xml, 'application/gpx+xml');
  };

  const handleExportKML = () => {
    if (!selectedRide) return;
    const xml = buildKML(selectedRide, ridePhotos);
    const slug = selectedRide.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'ruta';
    triggerFileDownload(`${slug}.kml`, xml, 'application/vnd.google-earth.kml+xml');
  };

  const handleAttachPhotoToRide = async (file: File) => {
    if (!selectedRide) return;
    const dataUrl = await compressPhotoToDataUrl(file);
    const midPt =
      selectedRide.trackPoints[Math.floor(selectedRide.trackPoints.length / 2)] || {
        lat: -34.6037,
        lng: -58.3816,
        ele: selectedRide.maxAltitudeM || 0,
      };
    const photo: RidePhoto = {
      id: `photo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      ownerId: userId || 'local',
      rideId: selectedRide.id,
      lat: midPt.lat,
      lng: midPt.lng,
      altitudeM: midPt.ele,
      caption: `Foto en ${selectedRide.region}`,
      dataUrl,
      capturedAt: Date.now(),
    };
    await savePhotoLocal(photo);
    setRidePhotos((prev) => [...prev, photo]);
    await onPhotoAddedToRide(selectedRide, photo);
  };

  const pendingSyncCount = rides.filter((r) => !r.synced).length;

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por ruta o provincia..."
            className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
          />
        </div>

        <div className="flex items-center gap-3">
          {isSignedIn && pendingSyncCount > 0 && (
            <button
              type="button"
              onClick={onSyncAll}
              disabled={isSyncing}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-2"
            >
              <Cloud className="w-4 h-4" />
              Sincronizar ({pendingSyncCount})
            </button>
          )}
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {rides.length} recorridos guardados
          </span>
        </div>
      </div>

      {rides.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Todavía no guardaste recorridos</h3>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Iniciá una salida desde el odómetro GPS para registrar tu distancia, perfil de altitud, fotos geolocalizadas y exportar a GPX o KML.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Ride List */}
          <div className="lg:col-span-4 space-y-2.5 max-h-[680px] overflow-y-auto pr-1">
            {filteredRides.map((ride) => {
              const active = selectedRide?.id === ride.id;
              return (
                <button
                  key={ride.id}
                  type="button"
                  onClick={() => setSelectedRideId(ride.id)}
                  className={`w-full text-left rounded-2xl border p-4 transition-colors ${
                    active
                      ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/30'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">{ride.title}</h3>
                    {ride.synced ? (
                      <span title="Sincronizado en la nube" className="shrink-0">
                        <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      </span>
                    ) : (
                      <span title="Guardado localmente" className="shrink-0">
                        <CloudOff className="w-4 h-4 text-slate-400" />
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>{ride.region}</span>
                    <span aria-hidden="true">·</span>
                    <span>{new Date(ride.startedAt).toLocaleDateString('es-AR')}</span>
                  </div>
                  <div className="mt-2.5 flex items-center gap-3 text-xs font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                    <span>{formatDistanceKm(ride.distanceMeters)} km</span>
                    <span aria-hidden="true">·</span>
                    <span>+{ride.elevationGainM} m</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDuration(ride.movingSeconds)}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Ride Detail + GPX/KML Export */}
          {selectedRide && (
            <div className="lg:col-span-8 space-y-5">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold text-slate-900 dark:text-white">{selectedRide.title}</h2>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" />
                        {selectedRide.region}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{new Date(selectedRide.startedAt).toLocaleString('es-AR')}</span>
                      <span aria-hidden="true">·</span>
                      <span>{selectedRide.synced ? 'Sincronizado en la nube' : 'Solo local'}</span>
                    </div>
                  </div>

                  {/* Export GPX / KML & Delete */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleExportGPX}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Exportar GPX
                    </button>
                    <button
                      type="button"
                      onClick={handleExportKML}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Exportar KML
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteRide(selectedRide.id)}
                      aria-label="Eliminar recorrido"
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:border-rose-300"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Summary Metrics */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 font-mono tabular-nums">
                  <div>
                    <p className="text-[11px] font-sans text-slate-500">Distancia total</p>
                    <p className="text-lg font-bold text-slate-900 dark:text-white">
                      {formatDistanceKm(selectedRide.distanceMeters)} km
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-sans text-slate-500">Tiempo / Promedio</p>
                    <p className="text-lg font-bold text-slate-900 dark:text-white">
                      {formatDuration(selectedRide.movingSeconds)} · {selectedRide.avgSpeedKmh.toFixed(1)} km/h
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-sans text-slate-500">Desnivel + / -</p>
                    <p className="text-lg font-bold text-slate-900 dark:text-white">
                      +{selectedRide.elevationGainM} / -{selectedRide.elevationLossM} m
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-sans text-slate-500">Altitud mín / máx</p>
                    <p className="text-lg font-bold text-slate-900 dark:text-white">
                      {selectedRide.minAltitudeM} / {selectedRide.maxAltitudeM} m
                    </p>
                  </div>
                </div>
              </div>

              {/* Route Map */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2">
                <LeafletOfflineMap
                  layerStyle={layerStyle}
                  offlineOnly={offlineOnlyMode}
                  isDark={isDark}
                  gpsLat={null}
                  gpsLng={null}
                  gpsAccuracyM={null}
                  trackPoints={selectedRide.trackPoints}
                  photos={ridePhotos}
                  highlightPoint={hoverPoint}
                  fitBoundsTrigger={fitTrigger}
                  onSelectPhoto={onSelectPhoto}
                  className="h-[320px] w-full"
                />
              </div>

              {/* Elevation Profile */}
              <AltitudeChart
                trackPoints={selectedRide.trackPoints}
                photos={ridePhotos}
                onHoverPoint={setHoverPoint}
                onSelectPhoto={onSelectPhoto}
              />

              {/* Geolocated Photos Gallery */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Fotos geolocalizadas ({ridePhotos.length})
                  </h3>
                  <input
                    ref={addPhotoInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleAttachPhotoToRide(file);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => addPhotoInputRef.current?.click()}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                  >
                    <Camera className="w-3.5 h-3.5 text-orange-500" />
                    Agregar foto
                  </button>
                </div>

                {ridePhotos.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Este recorrido no tiene fotos geolocalizadas adjuntas.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {ridePhotos.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onSelectPhoto(p)}
                        className="group text-left rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800"
                      >
                        <div className="aspect-[4/3] overflow-hidden">
                          <img
                            src={p.dataUrl}
                            alt={p.caption || 'Foto de ruta'}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                          />
                        </div>
                        <div className="p-2">
                          <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {p.caption || 'Punto fotográfico'}
                          </p>
                          <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {p.altitudeM} m · {p.lat.toFixed(3)}, {p.lng.toFixed(3)}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
