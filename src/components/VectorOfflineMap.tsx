import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import { ARGENTINA_DEFAULT_ZOOM, ARGENTINA_NATIONAL_CENTER } from '../data/argentinaRegions';
import {
  buildVectorMapStyle,
  ensurePMTilesProtocol,
  getPoiFilterClasses,
  mountOfflineVectorArchive,
  type PoiFilterCategory,
} from '../services/vectorMapService';
import { getPhotoByIdLocal, type PhotoPinMeta } from '../services/offlineDb';
import type { MapLayerStyle, Ride, RidePhoto, TrackPoint } from '../types/ride';

export interface VectorMapFeatureHit {
  id: string;
  name: string;
  categoryLabel: string;
  lat: number;
  lng: number;
}

interface VectorOfflineMapProps {
  layerStyle: MapLayerStyle;
  offlineOnly: boolean;
  isDark: boolean;
  gpsLat: number | null;
  gpsLng: number | null;
  gpsAccuracyM: number | null;
  trackPoints: TrackPoint[];
  savedRides?: Ride[];
  savedPhotoPins?: PhotoPinMeta[];
  photos: RidePhoto[];
  highlightPoint?: TrackPoint | null;
  fitBoundsTrigger?: number;
  centerGpsTrigger?: number;
  poiFilter?: PoiFilterCategory;
  flyToTarget?: { lat: number; lng: number; zoom?: number; seq: number } | null;
  onSelectPhoto?: (photo: RidePhoto) => void;
  onSelectSavedPhotoId?: (photoId: string) => void;
  onViewChange?: (view: { lat: number; lng: number; zoom: number }) => void;
  onMapModeChange?: (mode: 'offline-vector' | 'online-vector' | 'no-map-offline') => void;
  onVisibleFeaturesChange?: (hits: VectorMapFeatureHit[]) => void;
  className?: string;
}

const OVERLAY_SAVED_SRC = 'maxbike-saved-rides-src';
const OVERLAY_SAVED_PHOTOS_SRC = 'maxbike-saved-photos-src';
const OVERLAY_ROUTE_SRC = 'maxbike-route-src';
const OVERLAY_GPS_SRC = 'maxbike-gps-src';
const OVERLAY_HOVER_SRC = 'maxbike-hover-src';

function emptyFeatureCollection(): GeoJSON.FeatureCollection {
  return { type: 'FeatureCollection', features: [] };
}

function buildCirclePolygon(lat: number, lng: number, radiusMeters: number): GeoJSON.Feature<GeoJSON.Polygon> {
  const steps = 36;
  const coords: [number, number][] = [];
  const dLat = radiusMeters / 111320;
  const dLng = radiusMeters / (111320 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    coords.push([lng + dLng * Math.cos(theta), lat + dLat * Math.sin(theta)]);
  }
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [coords] },
  };
}

function translatePoiCategory(cls: string): string {
  const map: Record<string, string> = {
    bicycle: 'Bicicletería',
    bicycle_repair_station: 'Taller bici',
    bicycle_rental: 'Alquiler bici',
    fuel: 'Estación de servicio',
    charging_station: 'Carga eléctrica',
    supermarket: 'Supermercado',
    convenience: 'Almacén / Kiosco',
    grocery: 'Almacén',
    bakery: 'Panadería',
    restaurant: 'Restaurante',
    cafe: 'Café / Parador',
    fast_food: 'Comida rápida',
    drinking_water: 'Agua potable',
    water: 'Agua',
    hospital: 'Hospital',
    clinic: 'Clínica / Salita',
    pharmacy: 'Farmacia',
    camp_site: 'Camping',
    lodging: 'Alojamiento',
    city: 'Ciudad',
    town: 'Localidad',
    village: 'Pueblo',
    suburb: 'Barrio',
    neighbourhood: 'Barrio',
  };
  return map[cls] || cls;
}

function createTeardropPhotoMarkerEl(
  dataUrl: string,
  label: string,
  badgeNumber?: number,
  onClick?: () => void,
  isVideo = false
): HTMLButtonElement {
  const accent = isVideo ? '#0284C7' : '#EA580C';
  const root = document.createElement('button');
  root.type = 'button';
  root.setAttribute('aria-label', label);
  root.style.width = '42px';
  root.style.height = '50px';
  root.style.padding = '0';
  root.style.border = 'none';
  root.style.background = 'transparent';
  root.style.cursor = 'pointer';
  root.style.position = 'relative';

  const tip = document.createElement('div');
  tip.style.width = '12px';
  tip.style.height = '12px';
  tip.style.background = accent;
  tip.style.position = 'absolute';
  tip.style.bottom = '5px';
  tip.style.left = '15px';
  tip.style.transform = 'rotate(45deg)';
  tip.style.borderRight = '2px solid #FFFFFF';
  tip.style.borderBottom = '2px solid #FFFFFF';
  tip.style.boxShadow = '0 2px 5px rgba(0,0,0,0.3)';
  root.appendChild(tip);

  const circle = document.createElement('div');
  circle.style.width = '38px';
  circle.style.height = '38px';
  circle.style.borderRadius = '9999px';
  circle.style.border = `2.5px solid ${accent}`;
  circle.style.outline = '2px solid #FFFFFF';
  circle.style.overflow = 'hidden';
  circle.style.background = '#0F172A';
  circle.style.position = 'absolute';
  circle.style.top = '2px';
  circle.style.left = '2px';
  circle.style.boxShadow = '0 3px 9px rgba(0,0,0,0.4)';

  const img = document.createElement('img');
  img.src = dataUrl;
  img.alt = label;
  img.style.width = '100%';
  img.style.height = '100%';
  img.style.objectFit = 'cover';
  img.style.display = 'block';
  circle.appendChild(img);

  if (isVideo) {
    const playOverlay = document.createElement('span');
    playOverlay.style.position = 'absolute';
    playOverlay.style.inset = '0';
    playOverlay.style.display = 'flex';
    playOverlay.style.alignItems = 'center';
    playOverlay.style.justifyContent = 'center';
    playOverlay.style.background = 'rgba(15, 23, 42, 0.35)';
    playOverlay.innerHTML =
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="#FFFFFF" aria-hidden="true"><polygon points="7,4 20,12 7,20"/></svg>';
    circle.appendChild(playOverlay);
  }

  root.appendChild(circle);

  if (badgeNumber !== undefined) {
    const badge = document.createElement('span');
    badge.textContent = String(badgeNumber);
    badge.style.position = 'absolute';
    badge.style.top = '-2px';
    badge.style.right = '-2px';
    badge.style.minWidth = '17px';
    badge.style.height = '17px';
    badge.style.padding = '0 4px';
    badge.style.borderRadius = '9999px';
    badge.style.background = isVideo ? '#0EA5E9' : '#0284C7';
    badge.style.border = '1.5px solid #FFFFFF';
    badge.style.color = '#FFFFFF';
    badge.style.fontSize = '10px';
    badge.style.fontWeight = '700';
    badge.style.display = 'flex';
    badge.style.alignItems = 'center';
    badge.style.justifyContent = 'center';
    badge.style.boxShadow = '0 1px 3px rgba(0,0,0,0.3)';
    root.appendChild(badge);
  }

  if (onClick) {
    root.onclick = (ev) => {
      ev.stopPropagation();
      onClick();
    };
  }
  return root;
}

export const VectorOfflineMap: React.FC<VectorOfflineMapProps> = ({
  layerStyle,
  offlineOnly,
  isDark,
  gpsLat,
  gpsLng,
  gpsAccuracyM,
  trackPoints,
  savedRides = [],
  savedPhotoPins = [],
  photos,
  highlightPoint,
  fitBoundsTrigger = 0,
  centerGpsTrigger = 0,
  poiFilter = 'all',
  flyToTarget,
  onSelectPhoto,
  onSelectSavedPhotoId,
  onViewChange,
  onMapModeChange,
  onVisibleFeaturesChange,
  className = 'h-[420px] w-full',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const photoMarkersRef = useRef<maplibregl.Marker[]>([]);
  const savedPhotoMarkersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const thumbCacheRef = useRef<Map<string, string>>(new Map());
  const hasCenteredInitiallyRef = useRef(false);
  const styleReadyRef = useRef(false);

  const [mapMode, setMapMode] = useState<'offline-vector' | 'online-vector' | 'no-map-offline'>('online-vector');
  const [archiveVersion, setArchiveVersion] = useState(0);

  const trackPointsRef = useRef(trackPoints);
  const savedRidesRef = useRef(savedRides);
  const savedPhotoPinsRef = useRef(savedPhotoPins);
  const photosRef = useRef(photos);
  const gpsRef = useRef({ lat: gpsLat, lng: gpsLng, acc: gpsAccuracyM });
  const hoverRef = useRef(highlightPoint);
  const poiFilterRef = useRef(poiFilter);
  const onSelectSavedPhotoIdRef = useRef(onSelectSavedPhotoId);
  const onViewChangeRef = useRef(onViewChange);
  const onVisibleFeaturesRef = useRef(onVisibleFeaturesChange);

  trackPointsRef.current = trackPoints;
  savedRidesRef.current = savedRides;
  savedPhotoPinsRef.current = savedPhotoPins;
  photosRef.current = photos;
  gpsRef.current = { lat: gpsLat, lng: gpsLng, acc: gpsAccuracyM };
  hoverRef.current = highlightPoint;
  poiFilterRef.current = poiFilter;
  onSelectSavedPhotoIdRef.current = onSelectSavedPhotoId;
  onViewChangeRef.current = onViewChange;
  onVisibleFeaturesRef.current = onVisibleFeaturesChange;

  const syncOverlays = useCallback((map: maplibregl.Map) => {
    if (!map.isStyleLoaded() && !styleReadyRef.current) return;

    // 0. Saved rides overlay (rendered underneath active ride)
    const savedGeoJson: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: savedRidesRef.current
        .filter((r) => r.trackPoints.length >= 2)
        .map((r) => ({
          type: 'Feature' as const,
          properties: { id: r.id, title: r.title },
          geometry: {
            type: 'LineString' as const,
            coordinates: r.trackPoints.map((p) => [p.lng, p.lat]),
          },
        })),
    };

    const savedSrc = map.getSource(OVERLAY_SAVED_SRC) as maplibregl.GeoJSONSource | undefined;
    if (savedSrc) {
      savedSrc.setData(savedGeoJson);
    } else {
      map.addSource(OVERLAY_SAVED_SRC, { type: 'geojson', data: savedGeoJson });
      map.addLayer({
        id: 'maxbike-saved-rides-line',
        type: 'line',
        source: OVERLAY_SAVED_SRC,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#0284C7', 'line-width': 3.2, 'line-opacity': 0.8 },
      });
    }

    // 0b. Saved photo pins overlay (lightweight GPU circles, loads photo blob only when tapped)
    const savedPhotosGeoJson: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: savedPhotoPinsRef.current.map((pin) => ({
        type: 'Feature' as const,
        properties: { id: pin.id, caption: pin.caption },
        geometry: {
          type: 'Point' as const,
          coordinates: [pin.lng, pin.lat],
        },
      })),
    };

    const savedPhotosSrc = map.getSource(OVERLAY_SAVED_PHOTOS_SRC) as maplibregl.GeoJSONSource | undefined;
    if (savedPhotosSrc) {
      savedPhotosSrc.setData(savedPhotosGeoJson);
    } else {
      map.addSource(OVERLAY_SAVED_PHOTOS_SRC, { type: 'geojson', data: savedPhotosGeoJson });
      map.addLayer({
        id: 'maxbike-saved-photos-dot',
        type: 'circle',
        source: OVERLAY_SAVED_PHOTOS_SRC,
        paint: {
          'circle-radius': 6,
          'circle-color': '#F97316',
          'circle-stroke-color': '#FFFFFF',
          'circle-stroke-width': 2,
        },
      });
    }

    // 1. Route polyline source + casing/line layers
    const pts = trackPointsRef.current;
    const routeGeoJson: GeoJSON.FeatureCollection =
      pts.length >= 2
        ? {
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                properties: {},
                geometry: {
                  type: 'LineString',
                  coordinates: pts.map((p) => [p.lng, p.lat]),
                },
              },
            ],
          }
        : emptyFeatureCollection();

    const routeSrc = map.getSource(OVERLAY_ROUTE_SRC) as maplibregl.GeoJSONSource | undefined;
    if (routeSrc) {
      routeSrc.setData(routeGeoJson);
    } else {
      map.addSource(OVERLAY_ROUTE_SRC, { type: 'geojson', data: routeGeoJson });
      map.addLayer({
        id: 'maxbike-route-casing',
        type: 'line',
        source: OVERLAY_ROUTE_SRC,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#FFFFFF', 'line-width': 6.5, 'line-opacity': 0.85 },
      });
      map.addLayer({
        id: 'maxbike-route-line',
        type: 'line',
        source: OVERLAY_ROUTE_SRC,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#EA580C', 'line-width': 4, 'line-opacity': 0.96 },
      });
    }

    // 2. GPS accuracy halo + live position dot
    const g = gpsRef.current;
    const gpsGeoJson: GeoJSON.FeatureCollection =
      g.lat !== null && g.lng !== null
        ? {
            type: 'FeatureCollection',
            features: [
              buildCirclePolygon(g.lat, g.lng, Math.max(12, g.acc || 18)),
              {
                type: 'Feature',
                properties: { kind: 'point' },
                geometry: { type: 'Point', coordinates: [g.lng, g.lat] },
              },
            ],
          }
        : emptyFeatureCollection();

    const gpsSrc = map.getSource(OVERLAY_GPS_SRC) as maplibregl.GeoJSONSource | undefined;
    if (gpsSrc) {
      gpsSrc.setData(gpsGeoJson);
    } else {
      map.addSource(OVERLAY_GPS_SRC, { type: 'geojson', data: gpsGeoJson });
      map.addLayer({
        id: 'maxbike-gps-halo',
        type: 'fill',
        source: OVERLAY_GPS_SRC,
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: {
          'fill-color': '#38BDF8',
          'fill-opacity': 0.18,
          'fill-outline-color': '#0284C7',
        },
      });
      map.addLayer({
        id: 'maxbike-gps-dot',
        type: 'circle',
        source: OVERLAY_GPS_SRC,
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': 7,
          'circle-color': '#0284C7',
          'circle-stroke-color': '#FFFFFF',
          'circle-stroke-width': 2.5,
        },
      });
    }

    // 3. Hovered AltitudeChart point highlight
    const hp = hoverRef.current;
    const hoverGeoJson: GeoJSON.FeatureCollection = hp
      ? {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: {},
              geometry: { type: 'Point', coordinates: [hp.lng, hp.lat] },
            },
          ],
        }
      : emptyFeatureCollection();

    const hoverSrc = map.getSource(OVERLAY_HOVER_SRC) as maplibregl.GeoJSONSource | undefined;
    if (hoverSrc) {
      hoverSrc.setData(hoverGeoJson);
    } else {
      map.addSource(OVERLAY_HOVER_SRC, { type: 'geojson', data: hoverGeoJson });
      map.addLayer({
        id: 'maxbike-hover-dot',
        type: 'circle',
        source: OVERLAY_HOVER_SRC,
        paint: {
          'circle-radius': 7,
          'circle-color': '#EA580C',
          'circle-stroke-color': '#FFFFFF',
          'circle-stroke-width': 2,
        },
      });
    }
  }, []);

  const queryVisiblePois = useCallback((map: maplibregl.Map) => {
    if (!onVisibleFeaturesRef.current || !map.isStyleLoaded()) return;
    const classes = getPoiFilterClasses(poiFilterRef.current);
    const layerIds = ['poi_r1', 'poi_r7', 'poi_r20', 'poi_transit', 'maxbike-poi-highlight-circle'].filter((id) =>
      Boolean(map.getLayer(id))
    );
    if (layerIds.length === 0) {
      onVisibleFeaturesRef.current([]);
      return;
    }

    try {
      const rendered = map.queryRenderedFeatures(undefined, { layers: layerIds });
      const seen = new Set<string>();
      const hits: VectorMapFeatureHit[] = [];

      for (const feat of rendered) {
        if (feat.geometry.type !== 'Point') continue;
        const props = (feat.properties || {}) as Record<string, unknown>;
        const cls = String(props.subclass || props.class || '');
        if (classes.length > 0 && !classes.includes(cls) && !classes.includes(String(props.class || ''))) {
          continue;
        }
        const rawName = String(props.name || props['name:es'] || props['name:latin'] || '').trim();
        if (!rawName && classes.length === 0) continue;
        const label = rawName || translatePoiCategory(cls);
        const [lng, lat] = feat.geometry.coordinates;
        const key = `${label}-${lat.toFixed(4)}-${lng.toFixed(4)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        hits.push({
          id: key,
          name: label,
          categoryLabel: translatePoiCategory(cls),
          lat,
          lng,
        });
        if (hits.length >= 24) break;
      }

      onVisibleFeaturesRef.current(hits);
    } catch {
      onVisibleFeaturesRef.current([]);
    }
  }, []);

  const syncSavedPhotoTeardrops = useCallback((map: maplibregl.Map) => {
    const zoom = map.getZoom();
    const activeIds = new Set(photosRef.current.map((p) => p.id));
    const existing = savedPhotoMarkersRef.current;

    if (zoom < 11 || savedPhotoPinsRef.current.length === 0) {
      existing.forEach((m) => m.remove());
      existing.clear();
      return;
    }

    const bounds = map.getBounds();
    const visible = savedPhotoPinsRef.current
      .filter((p) => !activeIds.has(p.id) && bounds.contains([p.lng, p.lat]))
      .slice(0, 30);
    const visibleIds = new Set(visible.map((p) => p.id));

    for (const [id, marker] of existing.entries()) {
      if (!visibleIds.has(id)) {
        marker.remove();
        existing.delete(id);
      }
    }

    for (const pin of visible) {
      if (existing.has(pin.id)) continue;
      const cached = thumbCacheRef.current.get(pin.id);
      if (cached) {
        const el = createTeardropPhotoMarkerEl(
          cached,
          pin.caption || 'Recuerdo en ruta',
          undefined,
          () => {
            onSelectSavedPhotoIdRef.current?.(pin.id);
          },
          pin.mediaType === 'video'
        );
        const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
          .setLngLat([pin.lng, pin.lat])
          .addTo(map);
        existing.set(pin.id, marker);
      } else {
        void getPhotoByIdLocal(pin.id).then((full) => {
          if (!full || !mapRef.current || !visibleIds.has(pin.id) || existing.has(pin.id)) return;
          thumbCacheRef.current.set(pin.id, full.dataUrl);
          if (mapRef.current.getZoom() < 11) return;
          const el = createTeardropPhotoMarkerEl(
            full.dataUrl,
            full.caption || 'Recuerdo en ruta',
            undefined,
            () => {
              onSelectSavedPhotoIdRef.current?.(pin.id);
            },
            full.mediaType === 'video'
          );
          const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
            .setLngLat([pin.lng, pin.lat])
            .addTo(mapRef.current);
          existing.set(pin.id, marker);
        });
      }
    }
  }, []);

  // Listen for offline archive downloads/imports/deletes from anywhere in the app
  useEffect(() => {
    const onUpdated = () => setArchiveVersion((v) => v + 1);
    window.addEventListener('maxbike-vectormap-updated', onUpdated);
    return () => window.removeEventListener('maxbike-vectormap-updated', onUpdated);
  }, []);

  // Initialize MapLibre GL map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    ensurePMTilesProtocol();

    const initialCenter: [number, number] =
      gpsLat !== null && gpsLng !== null ? [gpsLng, gpsLat] : [ARGENTINA_NATIONAL_CENTER[1], ARGENTINA_NATIONAL_CENTER[0]];
    const initialZoom = gpsLat !== null && gpsLng !== null ? 13 : ARGENTINA_DEFAULT_ZOOM;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: { version: 8, sources: {}, layers: [] },
      center: initialCenter,
      zoom: initialZoom,
      maxZoom: 19,
      minZoom: 3,
      attributionControl: { compact: true },
    });

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: 'metric' }), 'bottom-left');

    const handleStyleLoad = () => {
      styleReadyRef.current = true;
      syncOverlays(map);
      queryVisiblePois(map);
      syncSavedPhotoTeardrops(map);
    };

    const emitView = () => {
      const c = map.getCenter();
      onViewChangeRef.current?.({
        lat: c.lat,
        lng: c.lng,
        zoom: Math.round(map.getZoom() * 10) / 10,
      });
    };

    const handleMoveOrIdle = () => {
      emitView();
      queryVisiblePois(map);
      syncSavedPhotoTeardrops(map);
    };

    map.on('style.load', handleStyleLoad);
    map.on('moveend', handleMoveOrIdle);
    map.on('zoomend', handleMoveOrIdle);
    map.on('idle', () => queryVisiblePois(map));
    map.on('click', 'maxbike-saved-photos-dot', (e) => {
      const id = e.features?.[0]?.properties?.id;
      if (typeof id === 'string') {
        onSelectSavedPhotoIdRef.current?.(id);
      }
    });
    map.on('mouseenter', 'maxbike-saved-photos-dot', () => {
      map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', 'maxbike-saved-photos-dot', () => {
      map.getCanvas().style.cursor = '';
    });
    emitView();

    mapRef.current = map;

    return () => {
      photoMarkersRef.current.forEach((m) => m.remove());
      photoMarkersRef.current = [];
      savedPhotoMarkersRef.current.forEach((m) => m.remove());
      savedPhotoMarkersRef.current.clear();
      map.off('style.load', handleStyleLoad);
      map.off('moveend', handleMoveOrIdle);
      map.off('zoomend', handleMoveOrIdle);
      map.remove();
      mapRef.current = null;
      styleReadyRef.current = false;
    };
  }, [queryVisiblePois, syncOverlays, syncSavedPhotoTeardrops]);

  // Load or update vector style whenever theme, layer, offline state, POI filter, or local archive changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    let cancelled = false;
    const apply = async () => {
      const hasOfflineArchive = await mountOfflineVectorArchive();
      if (cancelled) return;

      const { style, mode } = await buildVectorMapStyle({
        isDark,
        layerStyle,
        useOfflinePMTiles: hasOfflineArchive,
        offlineOnly,
        poiFilter,
      });
      if (cancelled) return;

      styleReadyRef.current = false;
      setMapMode(mode);
      onMapModeChange?.(mode);
      map.setStyle(style);
    };

    void apply();

    return () => {
      cancelled = true;
    };
  }, [archiveVersion, isDark, layerStyle, offlineOnly, onMapModeChange, poiFilter]);

  // Sync live overlays whenever GPS, route track, or hovered elevation point updates
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    syncOverlays(map);
    syncSavedPhotoTeardrops(map);

    if (!hasCenteredInitiallyRef.current && gpsLat !== null && gpsLng !== null && trackPoints.length === 0) {
      hasCenteredInitiallyRef.current = true;
      map.jumpTo({ center: [gpsLng, gpsLat], zoom: 13.5 });
    }
  }, [gpsAccuracyM, gpsLat, gpsLng, highlightPoint, savedPhotoPins, savedRides, syncOverlays, syncSavedPhotoTeardrops, trackPoints]);

  // Fit bounds when requested (e.g. saved ride detail)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || trackPoints.length < 2) return;
    const bounds = new maplibregl.LngLatBounds();
    for (const p of trackPoints) {
      bounds.extend([p.lng, p.lat]);
    }
    map.fitBounds(bounds, { padding: 40, maxZoom: 15, duration: 450 });
  }, [fitBoundsTrigger]);

  // Explicit center on GPS
  useEffect(() => {
    const map = mapRef.current;
    if (!map || centerGpsTrigger === 0 || gpsLat === null || gpsLng === null) return;
    map.flyTo({
      center: [gpsLng, gpsLat],
      zoom: Math.max(map.getZoom(), 14),
      duration: 550,
    });
  }, [centerGpsTrigger, gpsLat, gpsLng]);

  // Fly to searched feature / POI
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyToTarget) return;
    map.flyTo({
      center: [flyToTarget.lng, flyToTarget.lat],
      zoom: flyToTarget.zoom ?? Math.max(map.getZoom(), 16),
      duration: 600,
    });
  }, [flyToTarget]);

  // Photo pins (gotitas con mini foto para recorrido activo / seleccionado)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    photoMarkersRef.current.forEach((m) => m.remove());
    photoMarkersRef.current = [];

    photos.forEach((photo, idx) => {
      const el = createTeardropPhotoMarkerEl(
        photo.dataUrl,
        photo.caption || `Recuerdo ${idx + 1}`,
        idx + 1,
        () => onSelectPhoto?.(photo),
        photo.mediaType === 'video'
      );

      const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat([photo.lng, photo.lat])
        .addTo(map);
      photoMarkersRef.current.push(marker);
    });
  }, [onSelectPhoto, photos]);

  return (
    <div className={`${className} relative rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-900`}>
      <div ref={containerRef} className="w-full h-full" />

      {mapMode === 'no-map-offline' && (
        <div className="pointer-events-none absolute inset-x-3 bottom-10 flex justify-center">
          <div className="rounded-xl border border-amber-500/40 bg-slate-900/90 text-amber-100 px-3.5 py-2 text-xs font-medium shadow-lg max-w-md text-center">
            Sin conexión y sin mapa vectorial nacional guardado. Descargá o importá el archivo <strong>argentina.pmtiles</strong> en la pestaña Mapas.
          </div>
        </div>
      )}
    </div>
  );
};
