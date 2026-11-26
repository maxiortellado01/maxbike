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
  cumDistM: number[];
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
  liveAltitudeM: number;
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
  let diff = ((b - a + 540) % 360) - 180;
  return (a + diff * t + 360) % 360;
}

function ensurePlayablePoints(ride: Ride): TrackPoint[] {
  if (ride.trackPoints.length >= 2) {
    return ride.trackPoints;
  }
  const base = ride.trackPoints[0] || {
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

export function buildRecapTimeline(
  ride: Ride,
  photos: RidePhoto[],
  aspect: RecapAspectRatio,
  durationPreset: RecapDurationPreset
): RecapTimelinePlan {
  const points = ensurePlayablePoints(ride);
  const cumDistM: number[] = [0];
  let totalTrackDistM = 0;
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

    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
    if (p.ele < minEle) minEle = p.ele;
    if (p.ele > maxEle) {
      maxEle = p.ele;
      maxEleIdx = i;
    }
    if (p.spd > maxSpeedVal) {
      maxSpeedVal = p.spd;
      maxSpeedIdx = i;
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
  const zoomX = Math.log2((usableW * 360) / (lngSpan * 512 * Math.max(0.25, Math.cos((centerLat * Math.PI) / 180))));
  const zoomY = Math.log2((usableH * 180) / (latSpan * 512));
  const overviewZoom = clamp(Math.min(zoomX, zoomY) - 0.35, 5.2, 15.2);

  // Dynamic flyover zoom: close enough for 3D drama, zoomed out slightly on huge 100km+ rides
  const distKm = Math.max(0.5, (ride.distanceMeters || totalTrackDistM) / 1000);
  const flyoverZoom = clamp(
    distKm < 5 ? 15.6 : distKm < 25 ? 14.5 : distKm < 70 ? 13.4 : 12.4,
    overviewZoom + 0.6,
    16.2
  );

  // Smooth camera bearing along route so sharp turns stay cinematic
  const rawBearings: number[] = [];
  const lookAheadPts = Math.max(1, Math.min(18, Math.floor(points.length * 0.06)));
  for (let i = 0; i < points.length; i++) {
    const targetIdx = Math.min(points.length - 1, i + lookAheadPts);
    const fromIdx = targetIdx === i ? Math.max(0, i - 1) : i;
    const b = computeBearingDeg(
      points[fromIdx].lat,
      points[fromIdx].lng,
      points[targetIdx].lat,
      points[targetIdx].lng
    );
    rawBearings.push(b);
  }
  const smoothedBearings: number[] = [rawBearings[0] ?? 0];
  for (let i = 1; i < rawBearings.length; i++) {
    smoothedBearings.push(lerpAngleDeg(smoothedBearings[i - 1], rawBearings[i], 0.14));
  }

  // Timeline durations
  const introEndSec = 2.6;
  const outroDurationSec = 4.2;
  const baseFlyoverSec =
    durationPreset === 'short' ? 11.5 : durationPreset === 'detailed' ? 23.0 : 16.5;

  // Map up to 10 photos to route progress
  const usablePhotos = [...photos]
    .sort((a, b) => a.capturedAt - b.capturedAt)
    .slice(0, 10);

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

  // Sort by route progress and enforce subtle spacing so photos don't overlap
  rawPhotoStops.sort((a, b) => a.routeProgress - b.routeProgress);
  const photoHoldSec = durationPreset === 'short' ? 2.0 : durationPreset === 'detailed' ? 2.8 : 2.3;
  const totalPhotoHoldSec = rawPhotoStops.length * photoHoldSec;
  const flyoverDurationSec = baseFlyoverSec + totalPhotoHoldSec;
  const flyoverEndSec = introEndSec + flyoverDurationSec;
  const totalDurationSec = flyoverEndSec + outroDurationSec;

  // Place photo time windows sequentially along flyover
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

  // Helper to map routeProgress u -> timeline second (accounting for photo pauses)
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
    // Avoid colliding directly with max-speed callout
    const collides = calloutCues.some(
      (c) => Math.abs(c.startSec - tCenter) < 2.2
    );
    const startSec = collides ? Math.min(flyoverEndSec - 2.6, tCenter + 2.3) : Math.max(introEndSec + 0.4, tCenter - 0.5);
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
    cumDistM,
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
): { point: TrackPoint; index: number; bearing: number } {
  const { points, cumDistM, totalTrackDistM, smoothedBearings } = plan;
  const clampedU = clamp(u, 0, 1);

  if (points.length <= 1) {
    return { point: points[0], index: 0, bearing: smoothedBearings[0] ?? 0 };
  }

  if (totalTrackDistM <= 1) {
    const fIdx = clampedU * (points.length - 1);
    const i0 = Math.floor(fIdx);
    const i1 = Math.min(points.length - 1, i0 + 1);
    const frac = fIdx - i0;
    const p0 = points[i0];
    const p1 = points[i1];
    return {
      point: {
        lat: p0.lat + (p1.lat - p0.lat) * frac,
        lng: p0.lng + (p1.lng - p0.lng) * frac,
        ele: p0.ele + (p1.ele - p0.ele) * frac,
        ts: p0.ts + (p1.ts - p0.ts) * frac,
        spd: p0.spd + (p1.spd - p0.spd) * frac,
      },
      index: i0,
      bearing: lerpAngleDeg(smoothedBearings[i0] ?? 0, smoothedBearings[i1] ?? 0, frac),
    };
  }

  const targetDist = clampedU * totalTrackDistM;
  // Binary search in cumDistM
  let lo = 0;
  let hi = cumDistM.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (cumDistM[mid] <= targetDist) lo = mid;
    else hi = mid;
  }

  const d0 = cumDistM[lo];
  const d1 = cumDistM[hi];
  const segLen = Math.max(0.0001, d1 - d0);
  const frac = clamp((targetDist - d0) / segLen, 0, 1);
  const p0 = points[lo];
  const p1 = points[hi];

  return {
    point: {
      lat: p0.lat + (p1.lat - p0.lat) * frac,
      lng: p0.lng + (p1.lng - p0.lng) * frac,
      ele: p0.ele + (p1.ele - p0.ele) * frac,
      ts: p0.ts + (p1.ts - p0.ts) * frac,
      spd: p0.spd + (p1.spd - p0.spd) * frac,
    },
    index: lo,
    bearing: lerpAngleDeg(smoothedBearings[lo] ?? 0, smoothedBearings[hi] ?? 0, frac),
  };
}

export function evaluateRecapFrame(
  plan: RecapTimelinePlan,
  ride: Ride,
  tSec: number
): RecapFrameState {
  const t = clamp(tSec, 0, plan.totalDurationSec);
  const totalDistMeters = Math.max(ride.distanceMeters, plan.totalTrackDistM);

  // 1. INTRO PHASE: 3D tilted overview transitioning toward start point
  if (t < plan.introEndSec) {
    const p = t / plan.introEndSec;
    const ease = easeInOutCubic(p);
    const startPt = plan.points[0];
    const startBearing = plan.smoothedBearings[0] ?? 0;

    // Gentle zoom-in during final 35% of intro
    const zoomInT = clamp((p - 0.6) / 0.4, 0, 1);
    const zoomEase = easeInOutCubic(zoomInT);

    const centerLng = plan.overviewCenter[0] + (startPt.lng - plan.overviewCenter[0]) * zoomEase;
    const centerLat = plan.overviewCenter[1] + (startPt.lat - plan.overviewCenter[1]) * zoomEase;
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
      liveAltitudeM: Math.round(startPt.ele),
      liveMovingSec: 0,
      activePhoto: null,
      activeCallout: null,
    };
  }

  // 2. OUTRO PHASE: Smooth pull-out to full 3D overview with orbital drift
  if (t >= plan.flyoverEndSec) {
    const outroDur = Math.max(0.1, plan.totalDurationSec - plan.flyoverEndSec);
    const p = clamp((t - plan.flyoverEndSec) / outroDur, 0, 1);
    const pullOutEase = easeInOutCubic(clamp(p / 0.45, 0, 1));

    const endPt = plan.points[plan.points.length - 1];
    const endBearing = plan.smoothedBearings[plan.smoothedBearings.length - 1] ?? 0;

    const centerLng = endPt.lng + (plan.overviewCenter[0] - endPt.lng) * pullOutEase;
    const centerLat = endPt.lat + (plan.overviewCenter[1] - endPt.lat) * pullOutEase;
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
      liveAltitudeM: Math.round(endPt.ele),
      liveMovingSec: ride.movingSeconds,
      activePhoto: null,
      activeCallout: null,
    };
  }

  // 3. FLYOVER PHASE: Follow cyclist in 3D, pausing gracefully for photo pop-ups
  let activePhoto: RecapFrameState['activePhoto'] = null;
  let elapsedMovingTime = t - plan.introEndSec;
  let totalHoldDur = 0;

  for (const cue of plan.photoCues) {
    const cueDur = cue.endSec - cue.startSec;
    totalHoldDur += cueDur;
    if (t >= cue.startSec && t <= cue.endSec) {
      // Currently paused at this photo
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

  // Subtle zoom bump while showcasing a photo
  const photoZoomBoost = activePhoto ? Math.min(1, activePhoto.openFactor) * 0.45 : 0;

  // Check active milestone callout (suppressed if a photo card is open)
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

  return {
    phase: 'flyover',
    phaseProgress: (t - plan.introEndSec) / Math.max(0.1, plan.flyoverEndSec - plan.introEndSec),
    routeProgress,
    currentPoint: sampled.point,
    currentTrackIndex: sampled.index,
    cameraCenter: [sampled.point.lng, sampled.point.lat],
    cameraZoom: plan.flyoverZoom + photoZoomBoost,
    cameraPitch: 58,
    cameraBearing: sampled.bearing,
    liveDistanceM: totalDistMeters * routeProgress,
    liveSpeedKmh: sampled.point.spd > 0.3 ? sampled.point.spd : ride.avgSpeedKmh,
    liveAltitudeM: Math.round(sampled.point.ele),
    liveMovingSec: Math.round(ride.movingSeconds * routeProgress),
    activePhoto,
    activeCallout,
  };
}
