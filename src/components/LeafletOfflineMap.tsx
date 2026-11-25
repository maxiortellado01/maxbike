import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { ARGENTINA_DEFAULT_ZOOM, ARGENTINA_NATIONAL_CENTER } from '../data/argentinaRegions';
import { getTileBlob } from '../services/offlineDb';
import { getTileUrl, makeTileKey } from '../services/tileDownloader';
import type { MapLayerStyle, RidePhoto, TrackPoint } from '../types/ride';

interface LeafletOfflineMapProps {
  layerStyle: MapLayerStyle;
  offlineOnly: boolean;
  isDark: boolean;
  gpsLat: number | null;
  gpsLng: number | null;
  gpsAccuracyM: number | null;
  trackPoints: TrackPoint[];
  photos: RidePhoto[];
  highlightPoint?: TrackPoint | null;
  fitBoundsTrigger?: number;
  centerGpsTrigger?: number;
  onSelectPhoto?: (photo: RidePhoto) => void;
  onViewChange?: (view: { lat: number; lng: number; zoom: number }) => void;
  className?: string;
}

async function renderParentTileFallback(
  layer: MapLayerStyle,
  z: number,
  x: number,
  y: number
): Promise<string | null> {
  for (let dz = 1; dz <= 8 && z - dz >= 3; dz++) {
    const pz = z - dz;
    const scale = 1 << dz;
    const px = Math.floor(x / scale);
    const py = Math.floor(y / scale);
    const parentBlob = await getTileBlob(makeTileKey(layer, pz, px, py));
    if (!parentBlob) continue;

    try {
      const bitmap = await createImageBitmap(parentBlob);
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        bitmap.close();
        return null;
      }
      const subX = x % scale;
      const subY = y % scale;
      const sw = bitmap.width / scale;
      const sh = bitmap.height / scale;
      ctx.drawImage(bitmap, subX * sw, subY * sh, sw, sh, 0, 0, 256, 256);
      bitmap.close();
      return canvas.toDataURL('image/png');
    } catch {
      return null;
    }
  }
  return null;
}

function createOfflineFallbackTileDataUrl(z: number, x: number, y: number, isDark: boolean): string {
  const bg = isDark ? '#0F172A' : '#EEF2F6';
  const line = isDark ? '#1E293B' : '#CBD5E1';
  const text = isDark ? '#475569' : '#94A3B8';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256">
    <rect width="256" height="256" fill="${bg}"/>
    <path d="M0 128H256M128 0V256" stroke="${line}" stroke-width="1" stroke-dasharray="4 4"/>
    <rect x="0.5" y="0.5" width="255" height="255" fill="none" stroke="${line}" stroke-width="1"/>
    <text x="12" y="24" fill="${text}" font-family="monospace" font-size="10">Offline ${z}/${x}/${y}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const LeafletOfflineMap: React.FC<LeafletOfflineMapProps> = ({
  layerStyle,
  offlineOnly,
  isDark,
  gpsLat,
  gpsLng,
  gpsAccuracyM,
  trackPoints,
  photos,
  highlightPoint,
  fitBoundsTrigger = 0,
  centerGpsTrigger = 0,
  onSelectPhoto,
  onViewChange,
  className = 'h-[420px] w-full',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.GridLayer | null>(null);
  const polylineRef = useRef<L.Polyline | null>(null);
  const gpsMarkerRef = useRef<L.CircleMarker | null>(null);
  const gpsHaloRef = useRef<L.Circle | null>(null);
  const highlightMarkerRef = useRef<L.CircleMarker | null>(null);
  const photoLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const hasCenteredInitiallyRef = useRef(false);

  const offlineOnlyRef = useRef(offlineOnly);
  const layerStyleRef = useRef(layerStyle);
  const isDarkRef = useRef(isDark);
  const onViewChangeRef = useRef(onViewChange);
  offlineOnlyRef.current = offlineOnly;
  layerStyleRef.current = layerStyle;
  isDarkRef.current = isDark;
  onViewChangeRef.current = onViewChange;

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter: [number, number] =
      gpsLat !== null && gpsLng !== null ? [gpsLat, gpsLng] : ARGENTINA_NATIONAL_CENTER;
    const initialZoom = gpsLat !== null && gpsLng !== null ? 13 : ARGENTINA_DEFAULT_ZOOM;

    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: initialZoom,
      zoomControl: true,
      attributionControl: true,
    });

    const OfflineFirstLayer = L.GridLayer.extend({
      createTile: function (coords: L.Coords, done: L.DoneCallback) {
        const tile = document.createElement('img');
        tile.alt = '';
        tile.width = 256;
        tile.height = 256;
        tile.crossOrigin = 'anonymous';

        const currentStyle = layerStyleRef.current;
        const key = makeTileKey(currentStyle, coords.z, coords.x, coords.y);

        void getTileBlob(key)
          .then(async (blob) => {
            if (blob) {
              const objUrl = URL.createObjectURL(blob);
              tile.onload = () => {
                URL.revokeObjectURL(objUrl);
                done(undefined, tile);
              };
              tile.onerror = () => {
                URL.revokeObjectURL(objUrl);
                tile.src = createOfflineFallbackTileDataUrl(
                  coords.z,
                  coords.x,
                  coords.y,
                  isDarkRef.current
                );
                done(undefined, tile);
              };
              tile.src = objUrl;
              return;
            }

            if (offlineOnlyRef.current || !navigator.onLine) {
              const parentDataUrl = await renderParentTileFallback(
                currentStyle,
                coords.z,
                coords.x,
                coords.y
              );
              tile.onload = () => done(undefined, tile);
              tile.onerror = () => {
                tile.src = createOfflineFallbackTileDataUrl(
                  coords.z,
                  coords.x,
                  coords.y,
                  isDarkRef.current
                );
                done(undefined, tile);
              };
              tile.src =
                parentDataUrl ||
                createOfflineFallbackTileDataUrl(
                  coords.z,
                  coords.x,
                  coords.y,
                  isDarkRef.current
                );
              return;
            }

            tile.onload = () => done(undefined, tile);
            tile.onerror = () => {
              tile.src = createOfflineFallbackTileDataUrl(
                coords.z,
                coords.x,
                coords.y,
                isDarkRef.current
              );
              done(undefined, tile);
            };
            tile.src = getTileUrl(currentStyle, coords.z, coords.x, coords.y);
          })
          .catch(() => {
            tile.src = createOfflineFallbackTileDataUrl(
              coords.z,
              coords.x,
              coords.y,
              isDarkRef.current
            );
            done(undefined, tile);
          });

        return tile;
      },
    });

    const layer = new (OfflineFirstLayer as unknown as {
      new (opts?: L.GridLayerOptions): L.GridLayer;
    })({
      maxZoom: 17,
      minZoom: 3,
      tileSize: 256,
    });

    layer.addTo(map);
    const photoGroup = L.layerGroup().addTo(map);

    const emitView = () => {
      const c = map.getCenter();
      onViewChangeRef.current?.({
        lat: c.lat,
        lng: c.lng,
        zoom: map.getZoom(),
      });
    };
    map.on('moveend zoomend', emitView);
    emitView();

    mapRef.current = map;
    tileLayerRef.current = layer;
    photoLayerGroupRef.current = photoGroup;

    return () => {
      map.off('moveend zoomend', emitView);
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      polylineRef.current = null;
      gpsMarkerRef.current = null;
      gpsHaloRef.current = null;
      highlightMarkerRef.current = null;
      photoLayerGroupRef.current = null;
    };
  }, []);

  // Redraw tile layer when layerStyle, offlineOnly, or theme changes
  useEffect(() => {
    const map = mapRef.current;
    const layer = tileLayerRef.current;
    if (!map || !layer) return;
    const pane = map.getPane('tilePane');
    if (pane) {
      if (isDark) pane.classList.add('map-night-filter');
      else pane.classList.remove('map-night-filter');
    }
    layer.redraw();
  }, [layerStyle, offlineOnly, isDark]);

  // Update GPS live marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map || gpsLat === null || gpsLng === null) return;

    const latLng: [number, number] = [gpsLat, gpsLng];

    if (!gpsHaloRef.current) {
      gpsHaloRef.current = L.circle(latLng, {
        radius: Math.max(10, gpsAccuracyM || 18),
        color: '#0284C7',
        fillColor: '#38BDF8',
        fillOpacity: 0.16,
        weight: 1,
      }).addTo(map);
    } else {
      gpsHaloRef.current.setLatLng(latLng);
      gpsHaloRef.current.setRadius(Math.max(10, gpsAccuracyM || 18));
    }

    if (!gpsMarkerRef.current) {
      gpsMarkerRef.current = L.circleMarker(latLng, {
        radius: 7,
        color: '#FFFFFF',
        weight: 2.5,
        fillColor: '#0284C7',
        fillOpacity: 1,
      }).addTo(map);
    } else {
      gpsMarkerRef.current.setLatLng(latLng);
    }

    if (!hasCenteredInitiallyRef.current && trackPoints.length === 0) {
      hasCenteredInitiallyRef.current = true;
      map.setView(latLng, 13);
    }
  }, [gpsAccuracyM, gpsLat, gpsLng, trackPoints.length]);

  // Update route polyline
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const coords: [number, number][] = trackPoints.map((p) => [p.lat, p.lng]);
    if (coords.length === 0) {
      if (polylineRef.current) {
        polylineRef.current.remove();
        polylineRef.current = null;
      }
      return;
    }

    if (!polylineRef.current) {
      polylineRef.current = L.polyline(coords, {
        color: '#EA580C',
        weight: 4,
        opacity: 0.92,
        lineJoin: 'round',
      }).addTo(map);
    } else {
      polylineRef.current.setLatLngs(coords);
    }
  }, [trackPoints]);

  // Fit bounds when requested or when displaying a saved ride
  useEffect(() => {
    const map = mapRef.current;
    if (!map || trackPoints.length < 2) return;
    const bounds = L.latLngBounds(trackPoints.map((p) => [p.lat, p.lng] as [number, number]));
    map.fitBounds(bounds, { padding: [32, 32], maxZoom: 15 });
  }, [fitBoundsTrigger]);

  // Explicit center on GPS
  useEffect(() => {
    const map = mapRef.current;
    if (!map || centerGpsTrigger === 0 || gpsLat === null || gpsLng === null) return;
    map.setView([gpsLat, gpsLng], Math.max(map.getZoom(), 13), { animate: true });
  }, [centerGpsTrigger, gpsLat, gpsLng]);

  // Highlight point from AltitudeChart hover
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!highlightPoint) {
      if (highlightMarkerRef.current) {
        highlightMarkerRef.current.remove();
        highlightMarkerRef.current = null;
      }
      return;
    }
    const latLng: [number, number] = [highlightPoint.lat, highlightPoint.lng];
    if (!highlightMarkerRef.current) {
      highlightMarkerRef.current = L.circleMarker(latLng, {
        radius: 6,
        color: '#FFFFFF',
        weight: 2,
        fillColor: '#EA580C',
        fillOpacity: 1,
      }).addTo(map);
    } else {
      highlightMarkerRef.current.setLatLng(latLng);
    }
  }, [highlightPoint]);

  // Photo pins
  useEffect(() => {
    const group = photoLayerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    photos.forEach((photo, idx) => {
      const icon = L.divIcon({
        className: 'pedalsur-photo-pin',
        html: `<div style="width:28px;height:28px;border-radius:9999px;background:#EA580C;border:2px solid #FFFFFF;color:#FFFFFF;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:11px;box-shadow:0 2px 6px rgba(0,0,0,0.35);cursor:pointer;">${idx + 1}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });
      const marker = L.marker([photo.lat, photo.lng], { icon });
      marker.on('click', () => {
        onSelectPhoto?.(photo);
      });
      marker.addTo(group);
    });
  }, [onSelectPhoto, photos]);

  return <div ref={containerRef} className={`${className} rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-900`} />;
};
