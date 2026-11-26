import { haversineMeters } from './geoMath';
import type {
  GuidePoint,
  GuideRoute,
  PlannedRoute,
  RoutePlanMode,
  RouteTurnCue,
  TurnDirection,
} from '../types/ride';

const ROUTING_ENDPOINTS = [
  'https://routing.openstreetmap.de/routed-bike/route/v1/driving',
  'https://router.project-osrm.org/route/v1/cycling',
];

export interface PlannedRouteComputation {
  points: GuidePoint[];
  turns: RouteTurnCue[];
  totalDistanceMeters: number;
  estimatedMinutes: number;
  usedFallbackDirect: boolean;
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function computeBearingDeg(a: GuidePoint, b: GuidePoint): number {
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const dLng = toRad(b.lng - a.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function signedAngleDeltaDeg(fromBearing: number, toBearing: number): number {
  let diff = ((toBearing - fromBearing + 540) % 360) - 180;
  if (diff < -180) diff += 360;
  return diff;
}

export function computePolylineDistanceMeters(points: GuidePoint[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += haversineMeters(points[i - 1].lat, points[i - 1].lng, points[i].lat, points[i].lng);
  }
  return Math.round(total);
}

/**
 * Downsamples dense routed paths while always preserving start and end points.
 */
export function downsampleGuidePoints(points: GuidePoint[], maxPoints = 580): GuidePoint[] {
  if (points.length <= maxPoints) return points;
  const step = (points.length - 1) / (maxPoints - 1);
  const out: GuidePoint[] = [];
  for (let i = 0; i < maxPoints; i++) {
    const idx = Math.min(points.length - 1, Math.round(i * step));
    out.push(points[idx]);
  }
  return out;
}

/**
 * Densifies direct point-to-point segments so live off-route calculation remains accurate
 * even between waypoints spaced several kilometers apart.
 */
function buildDirectRoutePoints(waypoints: GuidePoint[]): GuidePoint[] {
  if (waypoints.length < 2) return waypoints;
  const out: GuidePoint[] = [];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    out.push({ lat: a.lat, lng: a.lng });
    const dist = haversineMeters(a.lat, a.lng, b.lat, b.lng);
    const steps = Math.min(25, Math.floor(dist / 200));
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      out.push({
        lat: Number((a.lat + (b.lat - a.lat) * t).toFixed(6)),
        lng: Number((a.lng + (b.lng - a.lng) * t).toFixed(6)),
      });
    }
  }
  const last = waypoints[waypoints.length - 1];
  out.push({ lat: last.lat, lng: last.lng });
  return downsampleGuidePoints(out, 550);
}

/**
 * Generates geometric turn-by-turn cues from any polyline when street-level routing steps
 * aren't available (offline direct routes, rural trails, or imported GPX files).
 */
export function deriveGeometricTurns(points: GuidePoint[]): RouteTurnCue[] {
  if (points.length < 2) return [];
  const cues: RouteTurnCue[] = [];
  let lastCueIdx = -1;

  for (let i = 1; i < points.length - 1; i++) {
    // Look ~40m back and ~40m forward to filter GPS micro-jitter
    let prevIdx = i - 1;
    while (prevIdx > 0 && haversineMeters(points[prevIdx].lat, points[prevIdx].lng, points[i].lat, points[i].lng) < 35) {
      prevIdx--;
    }
    let nextIdx = i + 1;
    while (
      nextIdx < points.length - 1 &&
      haversineMeters(points[i].lat, points[i].lng, points[nextIdx].lat, points[nextIdx].lng) < 35
    ) {
      nextIdx++;
    }

    const b1 = computeBearingDeg(points[prevIdx], points[i]);
    const b2 = computeBearingDeg(points[i], points[nextIdx]);
    const delta = signedAngleDeltaDeg(b1, b2);
    const absDelta = Math.abs(delta);

    if (absDelta < 40) continue;
    if (lastCueIdx >= 0) {
      const distFromLast = haversineMeters(
        points[lastCueIdx].lat,
        points[lastCueIdx].lng,
        points[i].lat,
        points[i].lng
      );
      if (distFromLast < 90) continue;
    }

    let direction: TurnDirection = 'straight';
    let instruction = 'Seguí por el camino';
    if (absDelta >= 145) {
      direction = 'uturn';
      instruction = 'Retomá en U';
    } else if (delta > 0) {
      if (absDelta >= 110) {
        direction = 'sharp_right';
        instruction = 'Curva cerrada a la derecha';
      } else if (absDelta >= 55) {
        direction = 'right';
        instruction = 'Girá a la derecha';
      } else {
        direction = 'slight_right';
        instruction = 'Mantenete a la derecha';
      }
    } else {
      if (absDelta >= 110) {
        direction = 'sharp_left';
        instruction = 'Curva cerrada a la izquierda';
      } else if (absDelta >= 55) {
        direction = 'left';
        instruction = 'Girá a la izquierda';
      } else {
        direction = 'slight_left';
        instruction = 'Mantenete a la izquierda';
      }
    }

    cues.push({
      lat: points[i].lat,
      lng: points[i].lng,
      pointIndex: i,
      direction,
      instruction,
    });
    lastCueIdx = i;
    if (cues.length >= 75) break;
  }

  const endPt = points[points.length - 1];
  cues.push({
    lat: endPt.lat,
    lng: endPt.lng,
    pointIndex: points.length - 1,
    direction: 'arrive',
    instruction: 'Llegada al destino',
  });
  return cues;
}

interface OsrmManeuver {
  type?: string;
  modifier?: string;
  location?: [number, number];
  exit?: number;
}

interface OsrmStep {
  name?: string;
  ref?: string;
  maneuver?: OsrmManeuver;
}

interface OsrmLeg {
  steps?: OsrmStep[];
}

interface OsrmRoute {
  distance?: number;
  duration?: number;
  geometry?: { coordinates?: [number, number][] };
  legs?: OsrmLeg[];
}

function mapOsrmManeuver(step: OsrmStep): { direction: TurnDirection; instruction: string } | null {
  const m = step.maneuver;
  if (!m) return null;
  const type = m.type || '';
  const mod = m.modifier || '';
  const road = (step.name || step.ref || '').trim();
  const roadSuffix = road ? ` por ${road.slice(0, 65)}` : '';

  if (type === 'depart') {
    return null;
  }
  if (type === 'arrive') {
    return { direction: 'arrive', instruction: 'Llegada al destino' };
  }
  if (type === 'roundabout' || type === 'rotary' || type === 'roundabout turn') {
    const exitTxt = typeof m.exit === 'number' && m.exit > 0 ? ` (salida ${m.exit})` : '';
    return {
      direction: 'roundabout',
      instruction: `En la rotonda${exitTxt}${roadSuffix}`,
    };
  }

  if (mod === 'uturn') {
    return { direction: 'uturn', instruction: `Retomá en U${roadSuffix}` };
  }
  if (mod === 'sharp left') {
    return { direction: 'sharp_left', instruction: `Girá cerrado a la izquierda${roadSuffix}` };
  }
  if (mod === 'left') {
    return { direction: 'left', instruction: `Girá a la izquierda${roadSuffix}` };
  }
  if (mod === 'slight left') {
    return { direction: 'slight_left', instruction: `Mantenete a la izquierda${roadSuffix}` };
  }
  if (mod === 'sharp right') {
    return { direction: 'sharp_right', instruction: `Girá cerrado a la derecha${roadSuffix}` };
  }
  if (mod === 'right') {
    return { direction: 'right', instruction: `Girá a la derecha${roadSuffix}` };
  }
  if (mod === 'slight right') {
    return { direction: 'slight_right', instruction: `Mantenete a la derecha${roadSuffix}` };
  }
  if (type === 'continue' || type === 'new name' || mod === 'straight') {
    if (!road) return null;
    return { direction: 'straight', instruction: `Seguí derecho${roadSuffix}` };
  }
  return null;
}

function findClosestPointIndex(points: GuidePoint[], lat: number, lng: number, minIdx = 0): number {
  let bestIdx = Math.min(minIdx, points.length - 1);
  let bestDist = Infinity;
  for (let i = Math.max(0, minIdx); i < points.length; i++) {
    const d = haversineMeters(lat, lng, points[i].lat, points[i].lng);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

async function fetchOsrmBikeRoute(waypoints: GuidePoint[]): Promise<OsrmRoute | null> {
  const coordsStr = waypoints.map((w) => `${w.lng.toFixed(6)},${w.lat.toFixed(6)}`).join(';');

  for (const base of ROUTING_ENDPOINTS) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 7500);
    try {
      const url = `${base}/${coordsStr}?overview=full&geometries=geojson&steps=true`;
      const res = await fetch(url, { signal: controller.signal });
      window.clearTimeout(timeout);
      if (!res.ok) continue;
      const json = (await res.json()) as { code?: string; routes?: OsrmRoute[] };
      if (json.code === 'Ok' && Array.isArray(json.routes) && json.routes[0]?.geometry?.coordinates?.length) {
        return json.routes[0];
      }
    } catch {
      window.clearTimeout(timeout);
    }
  }
  return null;
}

export async function computePlannedRoute(
  waypoints: GuidePoint[],
  mode: RoutePlanMode,
  offlineOnly: boolean
): Promise<PlannedRouteComputation> {
  if (waypoints.length < 2) {
    return {
      points: waypoints,
      turns: [],
      totalDistanceMeters: 0,
      estimatedMinutes: 0,
      usedFallbackDirect: false,
    };
  }

  if (mode === 'bike' && !offlineOnly && typeof navigator !== 'undefined' && navigator.onLine) {
    const osrm = await fetchOsrmBikeRoute(waypoints);
    if (osrm && osrm.geometry?.coordinates && osrm.geometry.coordinates.length >= 2) {
      const rawPoints: GuidePoint[] = osrm.geometry.coordinates.map(([lng, lat]) => ({
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
      }));
      const points = downsampleGuidePoints(rawPoints, 560);
      const totalDistanceMeters = Math.round(osrm.distance || computePolylineDistanceMeters(points));
      // Typical cycling average ~18 km/h if OSRM duration looks car-like or missing
      const osrmMins = osrm.duration ? Math.round(osrm.duration / 60) : 0;
      const realisticBikeMins = Math.max(1, Math.round((totalDistanceMeters / 1000 / 18) * 60));
      const estimatedMinutes = osrmMins > 0 && osrmMins >= realisticBikeMins * 0.55 ? osrmMins : realisticBikeMins;

      const turns: RouteTurnCue[] = [];
      let cursorIdx = 0;
      const legs = osrm.legs || [];
      for (let li = 0; li < legs.length; li++) {
        const steps = legs[li].steps || [];
        for (const step of steps) {
          const isIntermediateArrive = step.maneuver?.type === 'arrive' && li < legs.length - 1;
          if (isIntermediateArrive) continue;
          const mapped = mapOsrmManeuver(step);
          if (!mapped || !step.maneuver?.location) continue;
          const [lng, lat] = step.maneuver.location;
          const pIdx = findClosestPointIndex(points, lat, lng, cursorIdx);
          cursorIdx = pIdx;
          turns.push({
            lat: Number(lat.toFixed(6)),
            lng: Number(lng.toFixed(6)),
            pointIndex: pIdx,
            direction: mapped.direction,
            instruction: mapped.instruction.slice(0, 155),
            streetName: step.name ? step.name.slice(0, 65) : undefined,
          });
          if (turns.length >= 78) break;
        }
        if (turns.length >= 78) break;
      }

      const finalTurns = turns.length > 0 ? turns : deriveGeometricTurns(points);
      return {
        points,
        turns: finalTurns.slice(0, 80),
        totalDistanceMeters,
        estimatedMinutes,
        usedFallbackDirect: false,
      };
    }

    // Online routing failed or timed out -> gracefully fall back to direct segments
    const directPoints = buildDirectRoutePoints(waypoints);
    const totalDistanceMeters = computePolylineDistanceMeters(directPoints);
    return {
      points: directPoints,
      turns: deriveGeometricTurns(directPoints).slice(0, 80),
      totalDistanceMeters,
      estimatedMinutes: Math.max(1, Math.round((totalDistanceMeters / 1000 / 18) * 60)),
      usedFallbackDirect: true,
    };
  }

  const directPoints = buildDirectRoutePoints(waypoints);
  const totalDistanceMeters = computePolylineDistanceMeters(directPoints);
  return {
    points: directPoints,
    turns: deriveGeometricTurns(directPoints).slice(0, 80),
    totalDistanceMeters,
    estimatedMinutes: Math.max(1, Math.round((totalDistanceMeters / 1000 / 18) * 60)),
    usedFallbackDirect: mode === 'bike',
  };
}

export function plannedRouteToGuideRoute(route: PlannedRoute): GuideRoute {
  return {
    id: `guide_plan_${route.id}`,
    name: route.name,
    points: route.points,
    waypoints: route.waypoints,
    turns: route.turns.length > 0 ? route.turns : deriveGeometricTurns(route.points),
    totalDistanceMeters: route.totalDistanceMeters,
    source: 'planned',
    loadedAt: Date.now(),
  };
}

export interface RouteElevationProfile {
  gainM: number;
  lossM: number;
  minEleM: number;
  maxEleM: number;
  samples: Array<{ distKm: number; eleM: number }>;
  pointsWithEle: GuidePoint[];
}

export function computeElevationSummaryFromPoints(points: GuidePoint[]): RouteElevationProfile | null {
  const validCount = points.filter((p) => typeof p.ele === 'number' && Number.isFinite(p.ele)).length;
  if (validCount < 2) return null;

  let gain = 0;
  let loss = 0;
  let minEle = Infinity;
  let maxEle = -Infinity;
  let anchorEle: number | null = null;
  let cumDistM = 0;
  const samples: Array<{ distKm: number; eleM: number }> = [];

  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    if (i > 0) {
      cumDistM += haversineMeters(points[i - 1].lat, points[i - 1].lng, pt.lat, pt.lng);
    }
    if (typeof pt.ele !== 'number' || !Number.isFinite(pt.ele)) continue;
    const ele = pt.ele;
    if (ele < minEle) minEle = ele;
    if (ele > maxEle) maxEle = ele;
    if (anchorEle === null) {
      anchorEle = ele;
    } else {
      const diff = ele - anchorEle;
      if (diff >= 2.5) {
        gain += diff;
        anchorEle = ele;
      } else if (diff <= -2.5) {
        loss += Math.abs(diff);
        anchorEle = ele;
      }
    }
    samples.push({ distKm: Number((cumDistM / 1000).toFixed(2)), eleM: Math.round(ele) });
  }

  if (samples.length < 2 || !Number.isFinite(minEle) || !Number.isFinite(maxEle)) return null;
  return {
    gainM: Math.round(gain),
    lossM: Math.round(loss),
    minEleM: Math.round(minEle),
    maxEleM: Math.round(maxEle),
    samples,
    pointsWithEle: points,
  };
}

/**
 * Fetches terrain elevation along a planned route via Open-Meteo's free public elevation API
 * (up to ~65 sampled points to keep requests lightweight and fast).
 */
export async function fetchRouteElevationProfile(
  points: GuidePoint[],
  offlineOnly: boolean
): Promise<RouteElevationProfile | null> {
  if (points.length < 2) return null;

  // If the route already carries elevation data (e.g. imported GPX), compute directly offline
  const existing = computeElevationSummaryFromPoints(points);
  if (existing && (offlineOnly || (typeof navigator !== 'undefined' && !navigator.onLine))) {
    return existing;
  }

  if (offlineOnly || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return null;
  }

  const maxSamples = Math.min(points.length, 64);
  const sampleIndices: number[] = [];
  for (let i = 0; i < maxSamples; i++) {
    const idx = Math.min(points.length - 1, Math.round((i * (points.length - 1)) / (maxSamples - 1)));
    if (sampleIndices[sampleIndices.length - 1] !== idx) {
      sampleIndices.push(idx);
    }
  }
  if (sampleIndices.length < 2) return null;

  const lats = sampleIndices.map((i) => points[i].lat.toFixed(5)).join(',');
  const lngs = sampleIndices.map((i) => points[i].lng.toFixed(5)).join(',');

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(
      `https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lngs}`,
      { signal: controller.signal }
    );
    window.clearTimeout(timeout);
    if (!res.ok) return existing;
    const json = (await res.json()) as { elevation?: number[] };
    const elevations = json.elevation;
    if (!Array.isArray(elevations) || elevations.length !== sampleIndices.length) {
      return existing;
    }

    // Linearly interpolate elevation across all route points so exported GPX also has altitude
    const pointsWithEle: GuidePoint[] = points.map((p) => ({ ...p }));
    for (let s = 0; s < sampleIndices.length; s++) {
      const idx = sampleIndices[s];
      const ele = Number(elevations[s]);
      if (Number.isFinite(ele)) {
        pointsWithEle[idx].ele = Math.round(ele);
      }
    }
    for (let s = 0; s < sampleIndices.length - 1; s++) {
      const startIdx = sampleIndices[s];
      const endIdx = sampleIndices[s + 1];
      const startEle = pointsWithEle[startIdx].ele;
      const endEle = pointsWithEle[endIdx].ele;
      if (typeof startEle !== 'number' || typeof endEle !== 'number') continue;
      const span = Math.max(1, endIdx - startIdx);
      for (let k = startIdx + 1; k < endIdx; k++) {
        const ratio = (k - startIdx) / span;
        pointsWithEle[k].ele = Math.round(startEle + (endEle - startEle) * ratio);
      }
    }

    return computeElevationSummaryFromPoints(pointsWithEle);
  } catch {
    window.clearTimeout(timeout);
    return existing;
  }
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function plannedRouteToGpx(route: PlannedRoute): string {
  const safeName = escapeXml(route.name || 'Ruta MaxBike');
  const isoDate = new Date(route.updatedAtMs || Date.now()).toISOString();

  const wptsXml = route.waypoints
    .map((w, idx) => {
      const label = idx === 0 ? 'Inicio (A)' : idx === route.waypoints.length - 1 ? 'Destino (B)' : `Punto ${idx + 1}`;
      return `  <wpt lat="${w.lat.toFixed(6)}" lon="${w.lng.toFixed(6)}"><name>${escapeXml(label)}</name></wpt>`;
    })
    .join('\n');

  const trkptsXml = route.points
    .map((p) => {
      const eleTag = typeof p.ele === 'number' && Number.isFinite(p.ele) ? `<ele>${Math.round(p.ele)}</ele>` : '';
      return `      <trkpt lat="${p.lat.toFixed(6)}" lon="${p.lng.toFixed(6)}">${eleTag}</trkpt>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="MaxBike Argentina" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${safeName}</name>
    <time>${isoDate}</time>
  </metadata>
${wptsXml}
  <trk>
    <name>${safeName}</name>
    <trkseg>
${trkptsXml}
    </trkseg>
  </trk>
</gpx>`;
}

export async function shareOrDownloadPlannedRouteGpx(route: PlannedRoute): Promise<'shared' | 'downloaded'> {
  const gpxXml = plannedRouteToGpx(route);
  const slug = (route.name || 'ruta_maxbike')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 40) || 'ruta_maxbike';
  const fileName = `${slug}.gpx`;
  const blob = new Blob([gpxXml], { type: 'application/gpx+xml' });
  const file = new File([blob], fileName, { type: 'application/gpx+xml' });

  const nav = navigator as Navigator & {
    canShare?: (data: ShareData) => boolean;
  };
  const distKm = (route.totalDistanceMeters / 1000).toFixed(1);
  const gainText = route.elevationGainM ? ` · +${route.elevationGainM} m` : '';

  if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [file] }))) {
    try {
      await nav.share({
        title: `Ruta MaxBike: ${route.name}`,
        text: `Te comparto esta ruta en bici: ${route.name} (${distKm} km${gainText}). Abrila en MaxBike → Mapa → Mis rutas planificadas → Importar GPX.`,
        files: [file],
      });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'shared';
      }
      // Fall through to browser download
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return 'downloaded';
}

export function parseGpxToPlannedRouteDraft(
  xmlText: string,
  fileName = 'Ruta compartida.gpx'
): Omit<PlannedRoute, 'ownerId' | 'synced'> {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  if (doc.querySelector('parsererror')) {
    throw new Error('El archivo GPX no es válido o está dañado.');
  }

  const trkpts = Array.from(doc.getElementsByTagName('trkpt'));
  const nodes = trkpts.length > 0 ? trkpts : Array.from(doc.getElementsByTagName('rtept'));
  const rawPoints: GuidePoint[] = [];

  for (const node of nodes) {
    const lat = Number(node.getAttribute('lat'));
    const lng = Number(node.getAttribute('lon'));
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const eleNode = node.getElementsByTagName('ele')[0];
    const eleVal = eleNode ? Number(eleNode.textContent) : NaN;
    rawPoints.push({
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      ele: Number.isFinite(eleVal) ? Math.round(eleVal) : undefined,
    });
  }

  if (rawPoints.length < 2) {
    throw new Error('El archivo GPX necesita al menos 2 puntos de recorrido.');
  }

  const points = downsampleGuidePoints(rawPoints, 550);
  const wptNodes = Array.from(doc.getElementsByTagName('wpt'));
  let waypoints: GuidePoint[] = [];
  for (const w of wptNodes) {
    const lat = Number(w.getAttribute('lat'));
    const lng = Number(w.getAttribute('lon'));
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      waypoints.push({ lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) });
    }
  }
  if (waypoints.length < 2 || waypoints.length > 45) {
    // Pick up to 8 representative anchor points including exact start & end
    waypoints = downsampleGuidePoints(points, Math.min(8, points.length)).map((p) => ({
      lat: p.lat,
      lng: p.lng,
    }));
  }

  const nameNode =
    doc.querySelector('trk > name') ||
    doc.querySelector('rte > name') ||
    doc.querySelector('metadata > name');
  const cleanName = (nameNode?.textContent || fileName.replace(/\.gpx$/i, '')).trim().slice(0, 120) || 'Ruta importada';
  const totalDistanceMeters = computePolylineDistanceMeters(points);
  const estimatedMinutes = Math.max(1, Math.round((totalDistanceMeters / 1000 / 18) * 60));
  const eleSummary = computeElevationSummaryFromPoints(points);
  const now = Date.now();

  return {
    id: `plan_${now}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    mode: 'bike',
    waypoints,
    points,
    turns: deriveGeometricTurns(points).slice(0, 80),
    totalDistanceMeters,
    estimatedMinutes,
    elevationGainM: eleSummary?.gainM,
    createdAtMs: now,
    updatedAtMs: now,
  };
}

/**
 * Builds a live "Return to Start" guide route from current GPS back to the ride's origin point.
 * Uses bike road routing when online, and falls back seamlessly to retracing the recorded track
 * in reverse when offline in rural/mountain areas.
 */
export async function buildReturnToStartGuide(
  currentLat: number,
  currentLng: number,
  recordedPoints: Array<{ lat: number; lng: number; ele?: number }>,
  offlineOnly: boolean
): Promise<{ guide: GuideRoute; usedTrackRetrace: boolean }> {
  if (recordedPoints.length === 0) {
    throw new Error('Todavía no hay punto de inicio registrado en esta salida.');
  }
  const startPt: GuidePoint = {
    lat: Number(recordedPoints[0].lat.toFixed(6)),
    lng: Number(recordedPoints[0].lng.toFixed(6)),
  };
  const currPt: GuidePoint = {
    lat: Number(currentLat.toFixed(6)),
    lng: Number(currentLng.toFixed(6)),
  };

  const directDist = haversineMeters(currPt.lat, currPt.lng, startPt.lat, startPt.lng);
  if (directDist < 30) {
    throw new Error('Ya estás a menos de 30 metros del punto de inicio.');
  }

  // Try bike routing online first
  if (!offlineOnly && typeof navigator !== 'undefined' && navigator.onLine) {
    const computed = await computePlannedRoute([currPt, startPt], 'bike', false);
    if (!computed.usedFallbackDirect && computed.points.length >= 2) {
      return {
        usedTrackRetrace: false,
        guide: {
          id: `guide_return_${Date.now()}`,
          name: 'Regreso al inicio',
          points: computed.points,
          waypoints: [currPt, startPt],
          turns: computed.turns,
          totalDistanceMeters: computed.totalDistanceMeters,
          source: 'planned',
          loadedAt: Date.now(),
        },
      };
    }
  }

  // Offline / no-signal fallback: retrace recorded GPS track in reverse back to the exact origin
  const reversedTrack: GuidePoint[] =
    recordedPoints.length >= 2
      ? downsampleGuidePoints(
          [
            currPt,
            ...[...recordedPoints].reverse().map((p) => ({
              lat: Number(p.lat.toFixed(6)),
              lng: Number(p.lng.toFixed(6)),
              ele: typeof p.ele === 'number' ? Math.round(p.ele) : undefined,
            })),
          ],
          550
        )
      : buildDirectRoutePoints([currPt, startPt]);

  return {
    usedTrackRetrace: recordedPoints.length >= 2,
    guide: {
      id: `guide_return_${Date.now()}`,
      name: 'Regreso al inicio (por tu camino)',
      points: reversedTrack,
      waypoints: [currPt, startPt],
      turns: deriveGeometricTurns(reversedTrack),
      totalDistanceMeters: computePolylineDistanceMeters(reversedTrack),
      source: 'planned',
      loadedAt: Date.now(),
    },
  };
}
