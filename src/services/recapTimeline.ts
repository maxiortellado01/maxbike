import type { Ride, RidePhoto, TrackPoint } from '../types/ride';
import { haversineMeters } from './geoMath';

export type RecapAspectRatio = '9:16' | '16:9';
export type RecapDurationPreset = 'short' | 'normal' | 'detailed';

export interface RecapPhotoCue {
  photo: RidePhoto;
  routeProgress: number; // 0..1 along route distance
  kmAtPhoto: number;
  startSec: number;
  endSec: number;
}

export interface RecapCalloutCue {
  kind: 'max-speed' | 'max-altitude';
  label: string;
  valueText: string;
  routeProgress: number;
  startSec: number;
  endSec: number;
}

export interface RecapTimelinePlan {
  points: TrackPoint[];
  cameraPoints: Array<[number, number]>; // Gaussian-smoothed [lng, lat] for silky 3D drone glide
  cumDistM: number[];
  cumGainM: number[];
  runningMaxSpeedKmh: number[];
  smoothedSpeedsKmh: number[];
  smoothedGradesPct: number[];
  totalTrackDistM: number;
  overviewCenter: [number, number]; // [lng, lat]
  overviewZoom: number;
  flyoverZoom: number;
  introEndSec: number;
  flyoverEndSec: number;
  totalDurationSec: number;
  photoCues: RecapPhotoCue[];
  calloutCues: RecapCalloutCue[];
  minEle: number;
  maxEle: number;
  smoothedBearings: number[];
}

export interface RecapFrameState {
  phase: 'intro' | 'flyover' | 'outro';
  phaseProgress: number; // 0..1 within current phase
  routeProgress: number; // 0..1 along track
  currentPoint: TrackPoint;
  currentTrackIndex: number;
  cameraCenter: [number, number];
  cameraZoom: number;
  cameraPitch: number;
  cameraBearing: number;
  liveDistanceM: number;
  liveSpeedKmh: number;
  liveAvgSpeedKmh: number;
  liveMaxSpeedKmh: number;
  liveAltitudeM: number;
  liveElevationGainM: number;
  liveGradePct: number;
  liveMovingSec: number;
  activePhoto: {
    cue: RecapPhotoCue;
    openFactor: number; // 0..1 smooth pop in/out
  } | null;
  activeCallout: {
    cue: RecapCalloutCue;
    openFactor: number;
  } | null;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutBack(t: number): number {
  const x = clamp(t, 0, 1);
  const c1 = 1.4;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function computeBearingDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = Math.PI / 180;
  const phi1 = lat1 * rad;
  const phi2 = lat2 * rad;
  const dLambda = (lng2 - lng1) * rad;
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function lerpAngleDeg(a: number, b: number, t: number): number {
  const diff = ((b - a + 540) % 360) - 180;
  return (a + diff * t + 360) % 360;
}

/**
 * Downsamples dense GPS tracks to <= 260 smooth points for silky 30fps WebGL rendering
 * while preserving endpoints, peak speed, and peak elevation points.
 */
function ensurePlayablePoints(ride: Ride): TrackPoint[] {
  const raw = ride.trackPoints;
  if (raw.length < 2) {
    const base = raw[0] || {
      lat: -34.6037,
      lng: -58.3816,
      ele: ride.minAltitudeM || 25,
      ts: ride.startedAt || Date.now(),
      spd: ride.avgSpeedKmh || 0,
    };
    return [
      base,
      {
        ...base,
        lat: base.lat + 0.0005,
        lng: base.lng + 0.0005,
        ts: Math.max(ride.endedAt || base.ts + 60000, base.ts + 1000),
      },
    ];
  }

  const MAX_RENDER_POINTS = 260;
  if (raw.length <= MAX_RENDER_POINTS) {
    return raw;
  }

  // Keep important indices (first, last, max speed, max ele)
  let maxSpdIdx = 0;
  let maxEleIdx = 0;
  for (let i = 1; i < raw.length; i++) {
    if (raw[i].spd > raw[maxSpdIdx].spd) maxSpdIdx = i;
    if (raw[i].ele > raw[maxEleIdx].ele) maxEleIdx = i;
  }

  const keepSet = new Set<number>([0, raw.length - 1, maxSpdIdx, maxEleIdx]);
  const step = (raw.length - 1) / (MAX_RENDER_POINTS - 1);
  for (let i = 0; i < MAX_RENDER_POINTS; i++) {
    keepSet.add(Math.min(raw.length - 1, Math.round(i * step)));
  }

  const sortedIndices = Array.from(keepSet).sort((a, b) => a - b);
  return sortedIndices.map((idx) => raw[idx]);
}

/**
 * Smooths camera coordinates with a multi-pass symmetric moving average so raw GPS zigzag
 * noise never makes the 3D camera shake.
 */
function computeSmoothCameraPath(points: TrackPoint[]): Array<[number, number]> {
  let coords: Array<[number, number]> = points.map((p) => [p.lng, p.lat]);
  const n = coords.length;
  if (n < 4) return coords;

  const radius = Math.min(8, Math.max(2, Math.floor(n * 0.035)));
  // 2 passes approximate a smooth Gaussian low-pass filter
  for (let pass = 0; pass < 2; pass++) {
    const next: Array<[number, number]> = new Array(n);
    next[0] = coords[0];
    next[n - 1] = coords[n - 1];
    for (let i = 1; i < n - 1; i++) {
      let sumLng = 0;
      let sumLat = 0;
      let weightSum = 0;
      const start = Math.max(0, i - radius);
      const end = Math.min(n - 1, i + radius);
      for (let j = start; j <= end; j++) {
        const dist = Math.abs(j - i);
        const w = radius + 1 - dist;
        sumLng += coords[j][0] * w;
        sumLat += coords[j][1] * w;
        weightSum += w;
      }
      next[i] = [sumLng / weightSum, sumLat / weightSum];
    }
    coords = next;
  }
  return coords;
}

export function buildRecapTimeline(
  ride: Ride,
  photos: RidePhoto[],
  aspect: RecapAspectRatio,
  durationPreset: RecapDurationPreset,
  options?: { showIntro?: boolean; showOutro?: boolean }
): RecapTimelinePlan {
  const showIntro = options?.showIntro ?? true;
  const showOutro = options?.showOutro ?? true;

  const points = ensurePlayablePoints(ride);
  const cameraPoints = computeSmoothCameraPath(points);

  const cumDistM: number[] = [0];
  const cumGainM: number[] = [0];
  const runningMaxSpeedKmh: number[] = [Math.max(0, points[0].spd || 0)];
  let totalTrackDistM = 0;
  let totalGainAccum = 0;
  let gainAnchorEle = points[0].ele;

  let minLat = points[0].lat;
  let maxLat = points[0].lat;
  let minLng = points[0].lng;
  let maxLng = points[0].lng;
  let minEle = points[0].ele;
  let maxEle = points[0].ele;

  let maxSpeedIdx = 0;
  let maxSpeedVal = points[0].spd || 0;
  let maxEleIdx = 0;

  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    const prev = points[i - 1];
    totalTrackDistM += haversineMeters(prev.lat, prev.lng, p.lat, p.lng);
    cumDistM.push(totalTrackDistM);

    const eleDiff = p.ele - gainAnchorEle;
    if (eleDiff >= 2.0) {
      totalGainAccum += eleDiff;
      gainAnchorEle = p.ele;
    } else if (eleDiff <= -2.0) {
      gainAnchorEle = p.ele;
    }
    cumGainM.push(totalGainAccum);

    const safeSpd = p.spd > 0 && p.spd <= 85 ? p.spd : 0;
    runningMaxSpeedKmh.push(Math.max(runningMaxSpeedKmh[i - 1], safeSpd));

    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
    if (p.ele < minEle) minEle = p.ele;
    if (p.ele > maxEle) {
      maxEle = p.ele;
      maxEleIdx = i;
    }
    if (safeSpd > maxSpeedVal) {
      maxSpeedVal = safeSpd;
      maxSpeedIdx = i;
    }
  }

  // Smooth speed & grade per point so live HUD numbers glide naturally instead of jumping
  const smoothedSpeedsKmh: number[] = new Array(points.length);
  const smoothedGradesPct: number[] = new Array(points.length);
  const speedWin = 3;
  const gradeLook = Math.max(1, Math.min(5, Math.floor(points.length * 0.025)));

  for (let i = 0; i < points.length; i++) {
    let sSum = 0;
    let sCount = 0;
    for (let j = Math.max(0, i - speedWin); j <= Math.min(points.length - 1, i + speedWin); j++) {
      const sp = points[j].spd > 0.3 && points[j].spd <= 85 ? points[j].spd : ride.avgSpeedKmh;
      sSum += sp;
      sCount++;
    }
    smoothedSpeedsKmh[i] = sCount > 0 ? sSum / sCount : ride.avgSpeedKmh;

    const i0 = Math.max(0, i - gradeLook);
    const i1 = Math.min(points.length - 1, i + gradeLook);
    const distDelta = cumDistM[i1] - cumDistM[i0];
    const eleDelta = points[i1].ele - points[i0].ele;
    if (distDelta >= 15) {
      smoothedGradesPct[i] = clamp((eleDelta / distDelta) * 100, -25, 25);
    } else {
      smoothedGradesPct[i] = 0;
    }
  }

  const centerLat = (minLat + maxLat) / 2;
  const centerLng = (minLng + maxLng) / 2;
  const latSpan = Math.max(0.003, maxLat - minLat);
  const lngSpan = Math.max(0.003, maxLng - minLng);

  // Estimate overview zoom fitting route neatly inside canvas with HUD margins
  const canvasW = aspect === '9:16' ? 720 : 1280;
  const canvasH = aspect === '9:16' ? 1280 : 720;
  const usableW = canvasW * 0.72;
  const usableH = canvasH * 0.56;
  const zoomX = Math.log2(
    (usableW * 360) / (lngSpan * 512 * Math.max(0.25, Math.cos((centerLat * Math.PI) / 180)))
  );
  const zoomY = Math.log2((usableH * 180) / (latSpan * 512));
  const overviewZoom = clamp(Math.min(zoomX, zoomY) - 0.35, 5.2, 15.2);

  // Dynamic flyover zoom: close enough for 3D drama, zoomed out slightly on huge 100km+ rides
  const distKm = Math.max(0.5, (ride.distanceMeters || totalTrackDistM) / 1000);
  const flyoverZoom = clamp(
    distKm < 5 ? 15.5 : distKm < 25 ? 14.4 : distKm < 70 ? 13.3 : 12.3,
    overviewZoom + 0.6,
    16.0
  );

  // Bidirectional smoothed camera bearing from smoothed camera path (prevents lag & whiplash)
  const rawBearings: number[] = [];
  const lookAheadPts = Math.max(2, Math.min(18, Math.floor(cameraPoints.length * 0.08)));
  for (let i = 0; i < cameraPoints.length; i++) {
    const targetIdx = Math.min(cameraPoints.length - 1, i + lookAheadPts);
    const fromIdx = targetIdx === i ? Math.max(0, i - 1) : i;
    const b = computeBearingDeg(
      cameraPoints[fromIdx][1],
      cameraPoints[fromIdx][0],
      cameraPoints[targetIdx][1],
      cameraPoints[targetIdx][0]
    );
    rawBearings.push(b);
  }
  const fwdBearings: number[] = [rawBearings[0] ?? 0];
  for (let i = 1; i < rawBearings.length; i++) {
    fwdBearings.push(lerpAngleDeg(fwdBearings[i - 1], rawBearings[i], 0.1));
  }
  const smoothedBearings: number[] = new Array(fwdBearings.length);
  smoothedBearings[fwdBearings.length - 1] = fwdBearings[fwdBearings.length - 1];
  for (let i = fwdBearings.length - 2; i >= 0; i--) {
    smoothedBearings[i] = lerpAngleDeg(smoothedBearings[i + 1], fwdBearings[i], 0.16);
  }

  // Timeline durations
  const introEndSec = showIntro ? 2.6 : 0;
  const outroDurationSec = showOutro ? 4.2 : 0;
  const baseFlyoverSec =
    durationPreset === 'short' ? 11.5 : durationPreset === 'detailed' ? 23.0 : 16.5;

  // Map up to 10 photos to route progress
  const usablePhotos = [...photos].sort((a, b) => a.capturedAt - b.capturedAt).slice(0, 10);

  const rawPhotoStops = usablePhotos.map((photo) => {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < points.length; i++) {
      const d = haversineMeters(photo.lat, photo.lng, points[i].lat, points[i].lng);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    const rawU =
      totalTrackDistM > 5
        ? cumDistM[bestIdx] / totalTrackDistM
        : bestIdx / Math.max(1, points.length - 1);
    return {
      photo,
      routeProgress: clamp(rawU, 0.06, 0.94),
      kmAtPhoto: ((ride.distanceMeters || totalTrackDistM) * clamp(rawU, 0, 1)) / 1000,
    };
  });

  rawPhotoStops.sort((a, b) => a.routeProgress - b.routeProgress);
  const photoHoldSec = durationPreset === 'short' ? 2.0 : durationPreset === 'detailed' ? 2.8 : 2.3;
  const totalPhotoHoldSec = rawPhotoStops.length * photoHoldSec;
  const flyoverDurationSec = baseFlyoverSec + totalPhotoHoldSec;
  const flyoverEndSec = introEndSec + flyoverDurationSec;
  const totalDurationSec = flyoverEndSec + outroDurationSec;

  const photoCues: RecapPhotoCue[] = [];
  let accumulatedHold = 0;
  for (let i = 0; i < rawPhotoStops.length; i++) {
    const stop = rawPhotoStops[i];
    const startSec = introEndSec + stop.routeProgress * baseFlyoverSec + accumulatedHold;
    const endSec = startSec + photoHoldSec;
    photoCues.push({
      photo: stop.photo,
      routeProgress: stop.routeProgress,
      kmAtPhoto: stop.kmAtPhoto,
      startSec,
      endSec,
    });
    accumulatedHold += photoHoldSec;
  }

  const routeProgressToSec = (u: number): number => {
    let holdBefore = 0;
    for (const pc of photoCues) {
      if (pc.routeProgress <= u) {
        holdBefore += pc.endSec - pc.startSec;
      }
    }
    return introEndSec + u * baseFlyoverSec + holdBefore;
  };

  // Relive-style Peak Speed & Highest Point milestone callouts
  const calloutCues: RecapCalloutCue[] = [];
  if (ride.maxSpeedKmh >= 10 && points.length >= 3) {
    const u =
      totalTrackDistM > 5
        ? cumDistM[maxSpeedIdx] / totalTrackDistM
        : maxSpeedIdx / Math.max(1, points.length - 1);
    const tCenter = routeProgressToSec(clamp(u, 0.12, 0.88));
    calloutCues.push({
      kind: 'max-speed',
      label: 'Velocidad máxima',
      valueText: `${ride.maxSpeedKmh.toFixed(1)} km/h`,
      routeProgress: clamp(u, 0.12, 0.88),
      startSec: Math.max(introEndSec + 0.4, tCenter - 0.5),
      endSec: Math.min(flyoverEndSec - 0.4, tCenter + 2.4),
    });
  }

  if (maxEle - minEle >= 15 && points.length >= 3) {
    const u =
      totalTrackDistM > 5
        ? cumDistM[maxEleIdx] / totalTrackDistM
        : maxEleIdx / Math.max(1, points.length - 1);
    const tCenter = routeProgressToSec(clamp(u, 0.15, 0.9));
    const collides = calloutCues.some((c) => Math.abs(c.startSec - tCenter) < 2.2);
    const startSec = collides
      ? Math.min(flyoverEndSec - 2.6, tCenter + 2.3)
      : Math.max(introEndSec + 0.4, tCenter - 0.5);
    calloutCues.push({
      kind: 'max-altitude',
      label: 'Punto más alto',
      valueText: `${Math.round(maxEle)} m`,
      routeProgress: clamp(u, 0.15, 0.9),
      startSec,
      endSec: Math.min(flyoverEndSec - 0.3, startSec + 2.7),
    });
  }

  return {
    points,
    cameraPoints,
    cumDistM,
    cumGainM,
    runningMaxSpeedKmh,
    smoothedSpeedsKmh,
    smoothedGradesPct,
    totalTrackDistM,
    overviewCenter: [centerLng, centerLat],
    overviewZoom,
    flyoverZoom,
    introEndSec,
    flyoverEndSec,
    totalDurationSec,
    photoCues,
    calloutCues,
    minEle,
    maxEle,
    smoothedBearings,
  };
}

function samplePointAtProgress(
  plan: RecapTimelinePlan,
  u: number
): {
  point: TrackPoint;
  cameraCenter: [number, number];
  index: number;
  bearing: number;
  speedKmh: number;
  gradePct: number;
  gainM: number;
  maxSpeedSoFar: number;
} {
  const {
    points,
    cameraPoints,
    cumDistM,
    cumGainM,
    runningMaxSpeedKmh,
    smoothedSpeedsKmh,
    smoothedGradesPct,
    totalTrackDistM,
    smoothedBearings,
  } = plan;
  const clampedU = clamp(u, 0, 1);

  if (points.length <= 1) {
    return {
      point: points[0],
      cameraCenter: cameraPoints[0] ?? [points[0].lng, points[0].lat],
      index: 0,
      bearing: smoothedBearings[0] ?? 0,
      speedKmh: smoothedSpeedsKmh[0] ?? 0,
      gradePct: smoothedGradesPct[0] ?? 0,
      gainM: 0,
      maxSpeedSoFar: runningMaxSpeedKmh[0] ?? 0,
    };
  }

  let lo = 0;
  let hi = 1;
  let frac = 0;

  if (totalTrackDistM <= 1) {
    const fIdx = clampedU * (points.length - 1);
    lo = Math.floor(fIdx);
    hi = Math.min(points.length - 1, lo + 1);
    frac = fIdx - lo;
  } else {
    const targetDist = clampedU * totalTrackDistM;
    lo = 0;
    hi = cumDistM.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (cumDistM[mid] <= targetDist) lo = mid;
      else hi = mid;
    }
    const d0 = cumDistM[lo];
    const d1 = cumDistM[hi];
    const segLen = Math.max(0.0001, d1 - d0);
    frac = clamp((targetDist - d0) / segLen, 0, 1);
  }

  const p0 = points[lo];
  const p1 = points[hi];
  const c0 = cameraPoints[lo] ?? [p0.lng, p0.lat];
  const c1 = cameraPoints[hi] ?? [p1.lng, p1.lat];

  return {
    point: {
      lat: p0.lat + (p1.lat - p0.lat) * frac,
      lng: p0.lng + (p1.lng - p0.lng) * frac,
      ele: p0.ele + (p1.ele - p0.ele) * frac,
      ts: p0.ts + (p1.ts - p0.ts) * frac,
      spd: p0.spd + (p1.spd - p0.spd) * frac,
    },
    cameraCenter: [c0[0] + (c1[0] - c0[0]) * frac, c0[1] + (c1[1] - c0[1]) * frac],
    index: lo,
    bearing: lerpAngleDeg(smoothedBearings[lo] ?? 0, smoothedBearings[hi] ?? 0, frac),
    speedKmh:
      (smoothedSpeedsKmh[lo] ?? 0) +
      ((smoothedSpeedsKmh[hi] ?? 0) - (smoothedSpeedsKmh[lo] ?? 0)) * frac,
    gradePct:
      (smoothedGradesPct[lo] ?? 0) +
      ((smoothedGradesPct[hi] ?? 0) - (smoothedGradesPct[lo] ?? 0)) * frac,
    gainM: (cumGainM[lo] ?? 0) + ((cumGainM[hi] ?? 0) - (cumGainM[lo] ?? 0)) * frac,
    maxSpeedSoFar:
      (runningMaxSpeedKmh[lo] ?? 0) +
      ((runningMaxSpeedKmh[hi] ?? 0) - (runningMaxSpeedKmh[lo] ?? 0)) * frac,
  };
}

export function evaluateRecapFrame(
  plan: RecapTimelinePlan,
  ride: Ride,
  tSec: number
): RecapFrameState {
  const t = clamp(tSec, 0, plan.totalDurationSec);
  const totalDistMeters = Math.max(ride.distanceMeters, plan.totalTrackDistM);
  const totalPlanGain = Math.max(1, plan.cumGainM[plan.cumGainM.length - 1] ?? 1);
  const gainScale = ride.elevationGainM > 0 ? ride.elevationGainM / totalPlanGain : 1;

  // 1. INTRO PHASE: 3D tilted overview transitioning toward start point
  if (plan.introEndSec > 0 && t < plan.introEndSec) {
    const p = t / plan.introEndSec;
    const ease = easeInOutCubic(p);
    const startPt = plan.points[0];
    const startCam = plan.cameraPoints[0] ?? [startPt.lng, startPt.lat];
    const startBearing = plan.smoothedBearings[0] ?? 0;

    const zoomInT = clamp((p - 0.58) / 0.42, 0, 1);
    const zoomEase = easeInOutCubic(zoomInT);

    const centerLng = plan.overviewCenter[0] + (startCam[0] - plan.overviewCenter[0]) * zoomEase;
    const centerLat = plan.overviewCenter[1] + (startCam[1] - plan.overviewCenter[1]) * zoomEase;
    const zoom = plan.overviewZoom + (plan.flyoverZoom - plan.overviewZoom) * zoomEase;
    const pitch = 38 + 20 * ease;
    const bearing = lerpAngleDeg((startBearing - 22 + 360) % 360, startBearing, ease);

    return {
      phase: 'intro',
      phaseProgress: p,
      routeProgress: 0,
      currentPoint: startPt,
      currentTrackIndex: 0,
      cameraCenter: [centerLng, centerLat],
      cameraZoom: zoom,
      cameraPitch: pitch,
      cameraBearing: bearing,
      liveDistanceM: 0,
      liveSpeedKmh: 0,
      liveAvgSpeedKmh: 0,
      liveMaxSpeedKmh: 0,
      liveAltitudeM: Math.round(startPt.ele),
      liveElevationGainM: 0,
      liveGradePct: 0,
      liveMovingSec: 0,
      activePhoto: null,
      activeCallout: null,
    };
  }

  // 2. OUTRO PHASE: Smooth pull-out to full 3D overview with orbital drift
  if (plan.totalDurationSec > plan.flyoverEndSec && t >= plan.flyoverEndSec) {
    const outroDur = Math.max(0.1, plan.totalDurationSec - plan.flyoverEndSec);
    const p = clamp((t - plan.flyoverEndSec) / outroDur, 0, 1);
    const pullOutEase = easeInOutCubic(clamp(p / 0.45, 0, 1));

    const endPt = plan.points[plan.points.length - 1];
    const endCam = plan.cameraPoints[plan.cameraPoints.length - 1] ?? [endPt.lng, endPt.lat];
    const endBearing = plan.smoothedBearings[plan.smoothedBearings.length - 1] ?? 0;

    const centerLng = endCam[0] + (plan.overviewCenter[0] - endCam[0]) * pullOutEase;
    const centerLat = endCam[1] + (plan.overviewCenter[1] - endCam[1]) * pullOutEase;
    const zoom = plan.flyoverZoom + (plan.overviewZoom - plan.flyoverZoom) * pullOutEase;
    const pitch = 58 - 14 * pullOutEase;
    const bearing = (endBearing + p * 26) % 360;

    return {
      phase: 'outro',
      phaseProgress: p,
      routeProgress: 1,
      currentPoint: endPt,
      currentTrackIndex: plan.points.length - 1,
      cameraCenter: [centerLng, centerLat],
      cameraZoom: zoom,
      cameraPitch: pitch,
      cameraBearing: bearing,
      liveDistanceM: totalDistMeters,
      liveSpeedKmh: ride.avgSpeedKmh,
      liveAvgSpeedKmh: ride.avgSpeedKmh,
      liveMaxSpeedKmh: ride.maxSpeedKmh,
      liveAltitudeM: Math.round(endPt.ele),
      liveElevationGainM: ride.elevationGainM,
      liveGradePct: 0,
      liveMovingSec: ride.movingSeconds,
      activePhoto: null,
      activeCallout: null,
    };
  }

  // 3. FLYOVER PHASE: Follow cyclist smoothly in 3D, pausing gracefully for photo pop-ups
  let activePhoto: RecapFrameState['activePhoto'] = null;
  let elapsedMovingTime = t - plan.introEndSec;
  let totalHoldDur = 0;

  for (const cue of plan.photoCues) {
    const cueDur = cue.endSec - cue.startSec;
    totalHoldDur += cueDur;
    if (t >= cue.startSec && t <= cue.endSec) {
      elapsedMovingTime -= t - cue.startSec;
      const localT = (t - cue.startSec) / Math.max(0.01, cueDur);
      let openFactor = 1;
      if (localT < 0.16) {
        openFactor = easeOutBack(localT / 0.16);
      } else if (localT > 0.84) {
        openFactor = 1 - easeInOutCubic((localT - 0.84) / 0.16);
      }
      activePhoto = { cue, openFactor: clamp(openFactor, 0, 1.06) };
    } else if (t > cue.endSec) {
      elapsedMovingTime -= cueDur;
    }
  }

  const baseFlyoverSec = Math.max(0.1, plan.flyoverEndSec - plan.introEndSec - totalHoldDur);
  const routeProgress = clamp(elapsedMovingTime / baseFlyoverSec, 0, 1);
  const sampled = samplePointAtProgress(plan, routeProgress);

  const photoZoomBoost = activePhoto ? Math.min(1, activePhoto.openFactor) * 0.45 : 0;

  let activeCallout: RecapFrameState['activeCallout'] = null;
  if (!activePhoto) {
    for (const cue of plan.calloutCues) {
      if (t >= cue.startSec && t <= cue.endSec) {
        const dur = Math.max(0.1, cue.endSec - cue.startSec);
        const lt = (t - cue.startSec) / dur;
        let openFactor = 1;
        if (lt < 0.18) openFactor = easeInOutCubic(lt / 0.18);
        else if (lt > 0.8) openFactor = 1 - easeInOutCubic((lt - 0.8) / 0.2);
        activeCallout = { cue, openFactor: clamp(openFactor, 0, 1) };
        break;
      }
    }
  }

  const liveDistanceM = totalDistMeters * routeProgress;
  const liveMovingSec = Math.round(ride.movingSeconds * routeProgress);
  const computedAvg =
    liveMovingSec >= 5 ? (liveDistanceM / 1000) / (liveMovingSec / 3600) : ride.avgSpeedKmh;
  const liveAvgSpeedKmh = clamp(computedAvg, 0, Math.max(60, ride.maxSpeedKmh + 5));

  return {
    phase: 'flyover',
    phaseProgress: (t - plan.introEndSec) / Math.max(0.1, plan.flyoverEndSec - plan.introEndSec),
    routeProgress,
    currentPoint: sampled.point,
    currentTrackIndex: sampled.index,
    cameraCenter: sampled.cameraCenter,
    cameraZoom: plan.flyoverZoom + photoZoomBoost,
    cameraPitch: 57,
    cameraBearing: sampled.bearing,
    liveDistanceM,
    liveSpeedKmh: sampled.speedKmh > 0.3 ? sampled.speedKmh : ride.avgSpeedKmh,
    liveAvgSpeedKmh,
    liveMaxSpeedKmh: Math.min(ride.maxSpeedKmh, Math.max(sampled.maxSpeedSoFar, sampled.speedKmh)),
    liveAltitudeM: Math.round(sampled.point.ele),
    liveElevationGainM: Math.min(ride.elevationGainM, Math.round(sampled.gainM * gainScale)),
    liveGradePct: sampled.gradePct,
    liveMovingSec,
    activePhoto,
    activeCallout,
  };
}
