import { haversineMeters } from './geoMath';
import { deriveGeometricTurns } from './routePlanner';
import type { GuideNavigationStatus, GuidePoint, GuideRoute, NextTurnCueStatus, Ride } from '../types/ride';

const OFF_ROUTE_THRESHOLD_M = 65;

function computeGuideDistance(points: GuidePoint[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += haversineMeters(points[i - 1].lat, points[i - 1].lng, points[i].lat, points[i].lng);
  }
  return Math.round(total);
}

/**
 * Downsamples dense GPX files so live nearest-point navigation stays O(ms) on mobile CPUs.
 */
function simplifyGuidePoints(points: GuidePoint[], maxPoints = 900): GuidePoint[] {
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
 * Perpendicular distance in meters from point P to segment A-B using equirectangular local projection.
 */
function pointToSegmentMeters(
  pLat: number,
  pLng: number,
  a: GuidePoint,
  b: GuidePoint
): { distMeters: number; projRatio: number } {
  const cosLat = Math.max(0.2, Math.cos((pLat * Math.PI) / 180));
  const mPerDegLat = 111_320;
  const mPerDegLng = 111_320 * cosLat;

  const ax = (a.lng - pLng) * mPerDegLng;
  const ay = (a.lat - pLat) * mPerDegLat;
  const bx = (b.lng - pLng) * mPerDegLng;
  const by = (b.lat - pLat) * mPerDegLat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) {
    return { distMeters: Math.hypot(ax, ay), projRatio: 0 };
  }
  const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq));
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return { distMeters: Math.hypot(cx, cy), projRatio: t };
}

export function parseGpxToGuideRoute(xmlText: string, fallbackName = 'Ruta GPX'): GuideRoute {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const parseError = doc.querySelector('parsererror');
  if (parseError) {
    throw new Error('El archivo GPX no es válido o está dañado.');
  }

  const rawPoints: GuidePoint[] = [];
  const trkpts = Array.from(doc.getElementsByTagName('trkpt'));
  const nodes = trkpts.length > 0 ? trkpts : Array.from(doc.getElementsByTagName('rtept'));

  for (const node of nodes) {
    const lat = Number(node.getAttribute('lat'));
    const lng = Number(node.getAttribute('lon'));
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const eleNode = node.getElementsByTagName('ele')[0];
    const eleVal = eleNode ? Number(eleNode.textContent) : NaN;
    rawPoints.push({
      lat,
      lng,
      ele: Number.isFinite(eleVal) ? Math.round(eleVal) : undefined,
    });
  }

  if (rawPoints.length < 2) {
    throw new Error('El archivo GPX no contiene un recorrido válido (se necesitan al menos 2 puntos).');
  }

  const nameNode =
    doc.querySelector('trk > name') ||
    doc.querySelector('rte > name') ||
    doc.querySelector('metadata > name');
  const cleanName = (nameNode?.textContent || fallbackName.replace(/\.gpx$/i, '')).trim().slice(0, 70);

  const simplified = simplifyGuidePoints(rawPoints);
  return {
    id: `guide_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName || 'Ruta GPX',
    points: simplified,
    turns: deriveGeometricTurns(simplified),
    totalDistanceMeters: computeGuideDistance(simplified),
    source: 'gpx',
    loadedAt: Date.now(),
  };
}

export function createGuideRouteFromRide(ride: Ride): GuideRoute {
  const rawPoints: GuidePoint[] = ride.trackPoints.map((p) => ({
    lat: p.lat,
    lng: p.lng,
    ele: Math.round(p.ele),
  }));
  const simplified = simplifyGuidePoints(rawPoints);
  return {
    id: `guide_ride_${ride.id}`,
    name: ride.title,
    points: simplified,
    turns: deriveGeometricTurns(simplified),
    totalDistanceMeters: ride.distanceMeters || computeGuideDistance(simplified),
    source: 'history',
    loadedAt: Date.now(),
  };
}

/**
 * Evaluates current GPS position relative to a loaded GuideRoute, including
 * segment-accurate off-route detection and upcoming turn-by-turn cue distance.
 */
export function evaluateGuideProgress(
  lat: number,
  lng: number,
  guide: GuideRoute
): GuideNavigationStatus {
  const pts = guide.points;
  if (pts.length < 2) {
    return {
      offRouteMeters: 0,
      isOffRoute: false,
      remainingMeters: 0,
      progressPct: 0,
      nextTurn: null,
    };
  }

  let bestSegIdx = 0;
  let bestRatio = 0;
  let bestDist = Infinity;

  for (let i = 0; i < pts.length - 1; i++) {
    const { distMeters, projRatio } = pointToSegmentMeters(lat, lng, pts[i], pts[i + 1]);
    if (distMeters < bestDist) {
      bestDist = distMeters;
      bestSegIdx = i;
      bestRatio = projRatio;
    }
  }

  // Cumulative distance from current projected position along route
  const segLen = haversineMeters(pts[bestSegIdx].lat, pts[bestSegIdx].lng, pts[bestSegIdx + 1].lat, pts[bestSegIdx + 1].lng);
  const partialSegRemaining = segLen * (1 - bestRatio);

  const cumDistFromHere = new Array<number>(pts.length).fill(0);
  let running = partialSegRemaining;
  if (bestSegIdx + 1 < pts.length) {
    cumDistFromHere[bestSegIdx + 1] = running;
  }
  for (let i = bestSegIdx + 2; i < pts.length; i++) {
    running += haversineMeters(pts[i - 1].lat, pts[i - 1].lng, pts[i].lat, pts[i].lng);
    cumDistFromHere[i] = running;
  }

  const remaining = Math.round(running);
  const total = Math.max(1, guide.totalDistanceMeters || computeGuideDistance(pts));
  const completed = Math.max(0, total - remaining);
  const progressPct = Math.max(0, Math.min(100, Math.round((completed / total) * 100)));

  // Determine next upcoming turn cue
  const turns = guide.turns && guide.turns.length > 0 ? guide.turns : deriveGeometricTurns(pts);
  let nextTurn: NextTurnCueStatus | null = null;
  for (let ci = 0; ci < turns.length; ci++) {
    const cue = turns[ci];
    if (cue.pointIndex > bestSegIdx) {
      const distToCue = Math.round(cumDistFromHere[Math.min(cue.pointIndex, pts.length - 1)] || 0);
      if (distToCue >= 15 || cue.direction === 'arrive') {
        nextTurn = {
          direction: cue.direction,
          instruction: cue.instruction,
          distanceMeters: distToCue,
          cueIndex: ci,
        };
        break;
      }
    }
  }

  return {
    offRouteMeters: Math.round(bestDist),
    isOffRoute: bestDist > OFF_ROUTE_THRESHOLD_M,
    remainingMeters: remaining,
    progressPct,
    nextTurn,
  };
}
