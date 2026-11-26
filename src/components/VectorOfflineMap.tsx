import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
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
import { buildColoredTrackGeoJson } from '../services/geoMath';
import { CUSTOM_MARKER_META } from '../services/riderPrefs';
import type {
  CustomMapMarker,
  GuidePoint,
  GuideRoute,
  MapLayerStyle,
  Ride,
  RidePhoto,
  TrackColorMode,
  TrackPoint,
} from '../types/ride';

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
  trackColorMode?: TrackColorMode;
  guideRoute?: GuideRoute | null;
  plannerActive?: boolean;
  markerPlacementActive?: boolean;
  plannerWaypoints?: GuidePoint[];
  plannerRoutePoints?: GuidePoint[];
  onMapClick?: (coords: { lat: number; lng: number }) => void;
  onMovePlannerWaypoint?: (index: number, coords: { lat: number; lng: number }) => void;
  customMarkers?: CustomMapMarker[];
  onSelectCustomMarker?: (marker: CustomMapMarker) => void;
  savedRides?: Ride[];
  heatmapMode?: boolean;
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
  enableFullscreen?: boolean;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  className?: string;
}

const OVERLAY_SAVED_SRC = 'maxbike-saved-rides-src';
const OVERLAY_SAVED_PHOTOS_SRC = 'maxbike-saved-photos-src';
const OVERLAY_GUIDE_SRC = 'maxbike-guide-route-src';
const OVERLAY_PLANNER_SRC = 'maxbike-planner-route-src';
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

function createPlannerWaypointEl(index: number, total: number): HTMLDivElement {
  const isFirst = index === 0;
  const isLast = total > 1 && index === total - 1;
  const bg = isFirst ? '#16A34A' : isLast ? '#DC2626' : '#0284C7';
  const label = isFirst ? 'A' : isLast ? 'B' : String(index + 1);

  const el = document.createElement('div');
  el.style.width = '28px';
  el.style.height = '28px';
  el.style.borderRadius = '9999px';
  el.style.background = bg;
  el.style.border = '2.5px solid #FFFFFF';
  el.style.color = '#FFFFFF';
  el.style.fontSize = '12px';
  el.style.fontWeight = '800';
  el.style.display = 'flex';
  el.style.alignItems = 'center';
  el.style.justifyContent = 'center';
  el.style.boxShadow = '0 3px 8px rgba(0,0,0,0.4)';
  el.style.cursor = 'grab';
  el.style.userSelect = 'none';
  el.textContent = label;
  el.title = isFirst
    ? 'Punto de salida (arrastrá para mover)'
    : isLast
      ? 'Destino (arrastrá para mover)'
      : `Punto ${index + 1} (arrastrá para mover)`;
  return el;
}

function createPersonalMarkerEl(
  marker: CustomMapMarker,
  onClick?: () => void
): HTMLButtonElement {
  const meta = CUSTOM_MARKER_META[marker.category] || CUSTOM_MARKER_META.rest;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.setAttribute('aria-label', `${meta.label}: ${marker.name}`);
  btn.title = marker.note ? `${marker.name} — ${marker.note}` : `${marker.name} (${meta.label})`;
  btn.style.width = '30px';
  btn.style.height = '36px';
  btn.style.padding = '0';
  btn.style.border = 'none';
  btn.style.background = 'transparent';
  btn.style.cursor = 'pointer';
  btn.style.position = 'relative';

  const tip = document.createElement('div');
  tip.style.width = '10px';
  tip.style.height = '10px';
  tip.style.background = meta.color;
  tip.style.position = 'absolute';
  tip.style.bottom = '4px';
  tip.style.left = '10px';
  tip.style.transform = 'rotate(45deg)';
  tip.style.borderRight = '2px solid #FFFFFF';
  tip.style.borderBottom = '2px solid #FFFFFF';
  tip.style.boxShadow = '0 2px 4px rgba(0,0,0,0.35)';
  btn.appendChild(tip);

  const badge = document.createElement('div');
  badge.style.width = '26px';
  badge.style.height = '26px';
  badge.style.borderRadius = '9999px';
  badge.style.background = meta.color;
  badge.style.border = '2px solid #FFFFFF';
  badge.style.color = '#FFFFFF';
  badge.style.fontSize = '11px';
  badge.style.fontWeight = '900';
  badge.style.display = 'flex';
  badge.style.alignItems = 'center';
  badge.style.justifyContent = 'center';
  badge.style.position = 'absolute';
  badge.style.top = '1px';
  badge.style.left = '2px';
  badge.style.boxShadow = '0 3px 8px rgba(0,0,0,0.38)';
  badge.textContent = meta.badgeChar;
  btn.appendChild(badge);

  if (onClick) {
    btn.onclick = (ev) => {
      ev.stopPropagation();
      onClick();
    };
  }
  return btn;
}

export const VectorOfflineMap: React.FC<VectorOfflineMapProps> = ({
  layerStyle,
  offlineOnly,
  isDark,
  gpsLat,
  gpsLng,
  gpsAccuracyM,
  trackPoints,
  trackColorMode = 'solid',
  guideRoute = null,
  plannerActive = false,
  markerPlacementActive = false,
  plannerWaypoints = [],
  plannerRoutePoints = [],
  onMapClick,
  onMovePlannerWaypoint,
  customMarkers = [],
  onSelectCustomMarker,
  savedRides = [],
  heatmapMode = false,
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
  enableFullscreen = false,
  isFullscreen: controlledFullscreen,
  onToggleFullscreen,
  className = 'h-[420px] w-full',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const photoMarkersRef = useRef<maplibregl.Marker[]>([]);
  const plannerMarkersRef = useRef<maplibregl.Marker[]>([]);
  const customMapMarkersRef = useRef<maplibregl.Marker[]>([]);
  const savedPhotoMarkersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const thumbCacheRef = useRef<Map<string, string>>(new Map());
  const hasCenteredInitiallyRef = useRef(false);
  const styleReadyRef = useRef(false);

  const [mapMode, setMapMode] = useState<'offline-vector' | 'online-vector' | 'no-map-offline'>('online-vector');
  const [archiveVersion, setArchiveVersion] = useState(0);
  const [internalFullscreen, setInternalFullscreen] = useState(false);

  const isControlledFs = controlledFullscreen !== undefined || onToggleFullscreen !== undefined;
  const activeFullscreen = isControlledFs ? Boolean(controlledFullscreen) : internalFullscreen;

  const handleToggleFs = useCallback(() => {
    if (onToggleFullscreen) {
      onToggleFullscreen();
    } else if (enableFullscreen) {
      setInternalFullscreen((prev) => !prev);
    }
  }, [enableFullscreen, onToggleFullscreen]);

  // Lock body scroll & support Escape key when internal fullscreen is active
  useEffect(() => {
    if (isControlledFs || !internalFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setInternalFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [internalFullscreen, isControlledFs]);

  const trackPointsRef = useRef(trackPoints);
  const trackColorModeRef = useRef<TrackColorMode>(trackColorMode);
  const guideRouteRef = useRef<GuideRoute | null>(guideRoute);
  const plannerActiveRef = useRef<boolean>(plannerActive);
  const markerPlacementActiveRef = useRef<boolean>(markerPlacementActive);
  const plannerRoutePointsRef = useRef<GuidePoint[]>(plannerRoutePoints);
  const onMapClickRef = useRef(onMapClick);
  const onMovePlannerWaypointRef = useRef(onMovePlannerWaypoint);
  const onSelectCustomMarkerRef = useRef(onSelectCustomMarker);
  const savedRidesRef = useRef(savedRides);
  const heatmapModeRef = useRef(heatmapMode);
  const savedPhotoPinsRef = useRef(savedPhotoPins);
  const photosRef = useRef(photos);
  const gpsRef = useRef({ lat: gpsLat, lng: gpsLng, acc: gpsAccuracyM });
  const hoverRef = useRef(highlightPoint);
  const poiFilterRef = useRef(poiFilter);
  const onSelectSavedPhotoIdRef = useRef(onSelectSavedPhotoId);
  const onViewChangeRef = useRef(onViewChange);
  const onVisibleFeaturesRef = useRef(onVisibleFeaturesChange);

  trackPointsRef.current = trackPoints;
  trackColorModeRef.current = trackColorMode;
  guideRouteRef.current = guideRoute;
  plannerActiveRef.current = plannerActive;
  markerPlacementActiveRef.current = markerPlacementActive;
  plannerRoutePointsRef.current = plannerRoutePoints;
  onMapClickRef.current = onMapClick;
  onMovePlannerWaypointRef.current = onMovePlannerWaypoint;
  onSelectCustomMarkerRef.current = onSelectCustomMarker;
  savedRidesRef.current = savedRides;
  heatmapModeRef.current = heatmapMode;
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

    const isHeatmap = heatmapModeRef.current;
    const savedSrc = map.getSource(OVERLAY_SAVED_SRC) as maplibregl.GeoJSONSource | undefined;
    if (savedSrc) {
      savedSrc.setData(savedGeoJson);
      if (map.getLayer('maxbike-saved-rides-glow')) {
        map.setPaintProperty('maxbike-saved-rides-glow', 'line-opacity', isHeatmap ? 0.24 : 0);
      }
      if (map.getLayer('maxbike-saved-rides-line')) {
        map.setPaintProperty('maxbike-saved-rides-line', 'line-color', isHeatmap ? '#F97316' : '#0284C7');
        map.setPaintProperty('maxbike-saved-rides-line', 'line-width', isHeatmap ? 3.8 : 3.2);
        map.setPaintProperty('maxbike-saved-rides-line', 'line-opacity', isHeatmap ? 0.52 : 0.8);
      }
      if (map.getLayer('maxbike-saved-rides-core')) {
        map.setPaintProperty('maxbike-saved-rides-core', 'line-opacity', isHeatmap ? 0.65 : 0);
      }
    } else {
      map.addSource(OVERLAY_SAVED_SRC, { type: 'geojson', data: savedGeoJson });
      map.addLayer({
        id: 'maxbike-saved-rides-glow',
        type: 'line',
        source: OVERLAY_SAVED_SRC,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#F59E0B',
          'line-width': 13,
          'line-blur': 6,
          'line-opacity': isHeatmap ? 0.24 : 0,
        },
      });
      map.addLayer({
        id: 'maxbike-saved-rides-line',
        type: 'line',
        source: OVERLAY_SAVED_SRC,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': isHeatmap ? '#F97316' : '#0284C7',
          'line-width': isHeatmap ? 3.8 : 3.2,
          'line-opacity': isHeatmap ? 0.52 : 0.8,
        },
      });
      map.addLayer({
        id: 'maxbike-saved-rides-core',
        type: 'line',
        source: OVERLAY_SAVED_SRC,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#FDE047',
          'line-width': 1.5,
          'line-opacity': isHeatmap ? 0.65 : 0,
        },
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

    // 0c. GPX Guide route overlay (dashed violet-cyan line underneath active track)
    const guide = guideRouteRef.current;
    const guideGeoJson: GeoJSON.FeatureCollection =
      guide && guide.points.length >= 2
        ? {
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                properties: { kind: 'line' },
                geometry: {
                  type: 'LineString',
                  coordinates: guide.points.map((p) => [p.lng, p.lat]),
                },
              },
              {
                type: 'Feature',
                properties: { kind: 'start' },
                geometry: {
                  type: 'Point',
                  coordinates: [guide.points[0].lng, guide.points[0].lat],
                },
              },
              {
                type: 'Feature',
                properties: { kind: 'end' },
                geometry: {
                  type: 'Point',
                  coordinates: [
                    guide.points[guide.points.length - 1].lng,
                    guide.points[guide.points.length - 1].lat,
                  ],
                },
              },
            ],
          }
        : emptyFeatureCollection();

    const guideSrc = map.getSource(OVERLAY_GUIDE_SRC) as maplibregl.GeoJSONSource | undefined;
    if (guideSrc) {
      guideSrc.setData(guideGeoJson);
    } else {
      map.addSource(OVERLAY_GUIDE_SRC, { type: 'geojson', data: guideGeoJson });
      map.addLayer({
        id: 'maxbike-guide-casing',
        type: 'line',
        source: OVERLAY_GUIDE_SRC,
        filter: ['==', ['geometry-type'], 'LineString'],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#FFFFFF', 'line-width': 7, 'line-opacity': 0.72 },
      });
      map.addLayer({
        id: 'maxbike-guide-line',
        type: 'line',
        source: OVERLAY_GUIDE_SRC,
        filter: ['==', ['geometry-type'], 'LineString'],
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#7C3AED',
          'line-width': 4,
          'line-dasharray': [2.4, 1.8],
          'line-opacity': 0.94,
        },
      });
      map.addLayer({
        id: 'maxbike-guide-endpoints',
        type: 'circle',
        source: OVERLAY_GUIDE_SRC,
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': 6.5,
          'circle-color': ['match', ['get', 'kind'], 'start', '#22C55E', '#7C3AED'],
          'circle-stroke-color': '#FFFFFF',
          'circle-stroke-width': 2.2,
        },
      });
    }

    // 0d. Interactive Route Planner preview polyline (bright emerald)
    const planPts = plannerRoutePointsRef.current;
    const plannerGeoJson: GeoJSON.FeatureCollection =
      planPts.length >= 2
        ? {
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                properties: {},
                geometry: {
                  type: 'LineString',
                  coordinates: planPts.map((p) => [p.lng, p.lat]),
                },
              },
            ],
          }
        : emptyFeatureCollection();

    const plannerSrc = map.getSource(OVERLAY_PLANNER_SRC) as maplibregl.GeoJSONSource | undefined;
    if (plannerSrc) {
      plannerSrc.setData(plannerGeoJson);
    } else {
      map.addSource(OVERLAY_PLANNER_SRC, { type: 'geojson', data: plannerGeoJson });
      map.addLayer({
        id: 'maxbike-planner-casing',
        type: 'line',
        source: OVERLAY_PLANNER_SRC,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#FFFFFF', 'line-width': 8, 'line-opacity': 0.9 },
      });
      map.addLayer({
        id: 'maxbike-planner-line',
        type: 'line',
        source: OVERLAY_PLANNER_SRC,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#10B981', 'line-width': 4.8, 'line-opacity': 0.98 },
      });
    }

    // 1. Route polyline source + casing/line layers (supports solid, speed, and grade colors)
    const pts = trackPointsRef.current;
    const routeGeoJson = buildColoredTrackGeoJson(
      pts,
      trackColorModeRef.current,
      '#EA580C'
    ) as unknown as GeoJSON.FeatureCollection;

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
        paint: { 'line-color': '#FFFFFF', 'line-width': 6.8, 'line-opacity': 0.88 },
      });
      map.addLayer({
        id: 'maxbike-route-line',
        type: 'line',
        source: OVERLAY_ROUTE_SRC,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ['coalesce', ['get', 'color'], '#EA580C'],
          'line-width': 4.4,
          'line-opacity': 0.98,
        },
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
    map.on('error', (ev) => {
      if (ev?.error) {
        console.warn('[MaxBike MapLibre]', ev.error.message || ev.error);
      }
    });
    map.on('moveend', handleMoveOrIdle);
    map.on('zoomend', handleMoveOrIdle);
    map.on('idle', () => queryVisiblePois(map));
    map.on('click', (e) => {
      if ((plannerActiveRef.current || markerPlacementActiveRef.current) && onMapClickRef.current) {
        onMapClickRef.current({
          lat: Number(e.lngLat.lat.toFixed(6)),
          lng: Number(e.lngLat.lng.toFixed(6)),
        });
      }
    });
    map.on('click', 'maxbike-saved-photos-dot', (e) => {
      if (plannerActiveRef.current || markerPlacementActiveRef.current) return;
      const id = e.features?.[0]?.properties?.id;
      if (typeof id === 'string') {
        onSelectSavedPhotoIdRef.current?.(id);
      }
    });
    map.on('mouseenter', 'maxbike-saved-photos-dot', () => {
      if (!plannerActiveRef.current && !markerPlacementActiveRef.current) {
        map.getCanvas().style.cursor = 'pointer';
      }
    });
    map.on('mouseleave', 'maxbike-saved-photos-dot', () => {
      map.getCanvas().style.cursor =
        plannerActiveRef.current || markerPlacementActiveRef.current ? 'crosshair' : '';
    });
    emitView();

    mapRef.current = map;

    const resizeMap = () => {
      try {
        map.resize();
      } catch {
        // Ignore resize race on unmount
      }
    };
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      resizeObserver = new ResizeObserver(() => {
        resizeMap();
      });
      resizeObserver.observe(containerRef.current);
    }
    window.addEventListener('resize', resizeMap);

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener('resize', resizeMap);
      photoMarkersRef.current.forEach((m) => m.remove());
      photoMarkersRef.current = [];
      plannerMarkersRef.current.forEach((m) => m.remove());
      plannerMarkersRef.current = [];
      customMapMarkersRef.current.forEach((m) => m.remove());
      customMapMarkersRef.current = [];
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

  // Trigger an explicit resize pass whenever fullscreen state toggles
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const raf = window.requestAnimationFrame(() => map.resize());
    const t = window.setTimeout(() => map.resize(), 120);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t);
    };
  }, [activeFullscreen]);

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
  }, [
    gpsAccuracyM,
    gpsLat,
    gpsLng,
    guideRoute,
    heatmapMode,
    highlightPoint,
    plannerRoutePoints,
    savedPhotoPins,
    savedRides,
    syncOverlays,
    syncSavedPhotoTeardrops,
    trackColorMode,
    trackPoints,
  ]);

  // Fit map bounds to all historical rides when toggling personal Heatmap on
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !heatmapMode || savedRides.length === 0) return;
    const bounds = new maplibregl.LngLatBounds();
    let count = 0;
    for (const r of savedRides) {
      for (let i = 0; i < r.trackPoints.length; i += Math.max(1, Math.floor(r.trackPoints.length / 40))) {
        bounds.extend([r.trackPoints[i].lng, r.trackPoints[i].lat]);
        count++;
      }
    }
    if (count >= 2) {
      map.fitBounds(bounds, { padding: 48, maxZoom: 14, duration: 550 });
    }
  }, [heatmapMode]);

  // Update cursor & draggable numbered waypoint markers while planning a route or placing a personal marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = plannerActive || markerPlacementActive ? 'crosshair' : '';
  }, [markerPlacementActive, plannerActive]);

  // Personal saved map markers (water, bike shop, hazard, viewpoint, rest)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    customMapMarkersRef.current.forEach((m) => m.remove());
    customMapMarkersRef.current = [];

    if (!customMarkers || customMarkers.length === 0) return;

    customMarkers.forEach((cm) => {
      const el = createPersonalMarkerEl(cm, () => onSelectCustomMarkerRef.current?.(cm));
      const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat([cm.lng, cm.lat])
        .addTo(map);
      customMapMarkersRef.current.push(marker);
    });
  }, [customMarkers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    plannerMarkersRef.current.forEach((m) => m.remove());
    plannerMarkersRef.current = [];

    if (!plannerActive || plannerWaypoints.length === 0) return;

    plannerWaypoints.forEach((wp, idx) => {
      const el = createPlannerWaypointEl(idx, plannerWaypoints.length);
      const marker = new maplibregl.Marker({ element: el, draggable: true })
        .setLngLat([wp.lng, wp.lat])
        .addTo(map);
      marker.on('dragend', () => {
        const pos = marker.getLngLat();
        onMovePlannerWaypointRef.current?.(idx, {
          lat: Number(pos.lat.toFixed(6)),
          lng: Number(pos.lng.toFixed(6)),
        });
      });
      plannerMarkersRef.current.push(marker);
    });
  }, [plannerActive, plannerWaypoints]);

  // Fit bounds when a new GPX guide route is loaded
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !guideRoute || guideRoute.points.length < 2) return;
    const bounds = new maplibregl.LngLatBounds();
    for (const p of guideRoute.points) {
      bounds.extend([p.lng, p.lat]);
    }
    map.fitBounds(bounds, { padding: 42, maxZoom: 15, duration: 500 });
  }, [guideRoute?.id]);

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

  const showBuiltInFullscreenButton =
    (enableFullscreen && !isControlledFs) || (isControlledFs && !activeFullscreen && Boolean(onToggleFullscreen));

  const wrapperClass =
    !isControlledFs && internalFullscreen
      ? 'fixed inset-0 z-[45] w-screen h-[100dvh] rounded-none overflow-hidden bg-slate-100 dark:bg-slate-900'
      : `${className} relative ${activeFullscreen ? 'rounded-none' : 'rounded-2xl'} overflow-hidden bg-slate-100 dark:bg-slate-900`;

  return (
    <div className={wrapperClass}>
      <div ref={containerRef} className="w-full h-full" />

      {showBuiltInFullscreenButton && (
        <button
          type="button"
          onClick={handleToggleFs}
          title={activeFullscreen ? 'Salir de pantalla completa' : 'Ver mapa a pantalla completa'}
          aria-label={activeFullscreen ? 'Salir de pantalla completa' : 'Ver mapa a pantalla completa'}
          className={`absolute left-3 z-20 inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300/80 dark:border-slate-700/90 bg-white/92 dark:bg-slate-900/90 backdrop-blur-md text-xs font-bold text-slate-800 dark:text-slate-100 shadow-md hover:bg-white dark:hover:bg-slate-800 transition-colors ${
            !isControlledFs && internalFullscreen ? 'top-[max(0.75rem,env(safe-area-inset-top))]' : 'top-3'
          }`}
        >
          {activeFullscreen ? (
            <>
              <Minimize2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <span>Salir</span>
            </>
          ) : (
            <>
              <Maximize2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <span>Pantalla completa</span>
            </>
          )}
        </button>
      )}

      {trackColorMode !== 'solid' && trackPoints.length >= 2 && (
        <div className="pointer-events-none absolute right-2.5 bottom-7 rounded-xl border border-slate-300/60 dark:border-slate-700/80 bg-white/90 dark:bg-slate-900/90 backdrop-blur-sm px-2.5 py-1.5 text-[10px] font-mono text-slate-700 dark:text-slate-200 shadow-sm">
          {trackColorMode === 'speed' ? (
            <div className="flex items-center gap-1.5">
              <span className="font-sans font-bold">Vel:</span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#38BDF8]" />
                &lt;12
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#22C55E]" />
                20
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#EAB308]" />
                28
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#EF4444]" />
                36+
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <span className="font-sans font-bold">Pend:</span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#0EA5E9]" />
                Bajada
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#22C55E]" />
                Llano
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#F59E0B]" />
                +3%
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#EF4444]" />
                +9%
              </span>
            </div>
          )}
        </div>
      )}

      {heatmapMode && savedRides.length > 0 && (
        <div
          className={`pointer-events-none absolute left-3 rounded-xl border border-orange-500/40 bg-slate-950/85 text-amber-100 backdrop-blur-sm px-3 py-1.5 text-[11px] font-semibold shadow-md flex items-center gap-2 ${
            activeFullscreen
              ? 'top-[calc(max(0.75rem,env(safe-area-inset-top))+3.5rem)]'
              : showBuiltInFullscreenButton
                ? 'top-14'
                : 'top-3'
          }`}
        >
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-gradient-to-tr from-orange-500 to-yellow-300" />
          <span>
            Mapa de calor · {savedRides.length} {savedRides.length === 1 ? 'recorrido' : 'recorridos'} ·{' '}
            {(savedRides.reduce((s, r) => s + r.distanceMeters, 0) / 1000).toFixed(1)} km
          </span>
        </div>
      )}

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
