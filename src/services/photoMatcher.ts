import type { Ride, TrackPoint } from '../types/ride';
import type { PhotoExifMeta } from './exifParser';

export interface InterpolatedLocation {
  lat: number;
  lng: number;
  altitudeM: number;
  clamped: boolean;
}

export type PhotoMatchMethod = 'timestamp-track' | 'exif-gps' | 'ride-midpoint';

export interface RidePhotoMatchResult {
  ride: Ride;
  lat: number;
  lng: number;
  altitudeM: number;
  capturedAt: number;
  method: PhotoMatchMethod;
}

export function interpolateTrackAtTime(
  trackPoints: TrackPoint[],
  targetTs: number,
  toleranceMs = 10 * 60_000
): InterpolatedLocation | null {
  if (!trackPoints || trackPoints.length === 0) return null;

  const first = trackPoints[0];
  const last = trackPoints[trackPoints.length - 1];

  if (targetTs <= first.ts) {
    if (first.ts - targetTs > toleranceMs) return null;
    return {
      lat: first.lat,
      lng: first.lng,
      altitudeM: Math.round(first.ele || 0),
      clamped: true,
    };
  }

  if (targetTs >= last.ts) {
    if (targetTs - last.ts > toleranceMs) return null;
    return {
      lat: last.lat,
      lng: last.lng,
      altitudeM: Math.round(last.ele || 0),
      clamped: true,
    };
  }

  // Binary search for surrounding track points
  let lo = 0;
  let hi = trackPoints.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (trackPoints[mid].ts <= targetTs) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  const idxBefore = Math.max(0, hi);
  const idxAfter = Math.min(trackPoints.length - 1, idxBefore + 1);
  const ptA = trackPoints[idxBefore];
  const ptB = trackPoints[idxAfter];

  const span = ptB.ts - ptA.ts;
  if (span <= 0) {
    return {
      lat: ptA.lat,
      lng: ptA.lng,
      altitudeM: Math.round(ptA.ele || 0),
      clamped: false,
    };
  }

  const ratio = Math.max(0, Math.min(1, (targetTs - ptA.ts) / span));
  return {
    lat: Number((ptA.lat + (ptB.lat - ptA.lat) * ratio).toFixed(6)),
    lng: Number((ptA.lng + (ptB.lng - ptA.lng) * ratio).toFixed(6)),
    altitudeM: Math.round((ptA.ele || 0) + ((ptB.ele || 0) - (ptA.ele || 0)) * ratio),
    clamped: false,
  };
}

export function matchPhotoToAllRidesByTime(
  rides: Ride[],
  exif: PhotoExifMeta,
  toleranceMs = 10 * 60_000
): RidePhotoMatchResult | null {
  const ts = exif.capturedAt;
  let bestRide: Ride | null = null;
  let bestGap = Number.POSITIVE_INFINITY;

  for (const ride of rides) {
    if (ts >= ride.startedAt && ts <= ride.endedAt) {
      bestRide = ride;
      bestGap = 0;
      break;
    }
    const gap = ts < ride.startedAt ? ride.startedAt - ts : ts - ride.endedAt;
    if (gap <= toleranceMs && gap < bestGap) {
      bestGap = gap;
      bestRide = ride;
    }
  }

  if (!bestRide) return null;

  const interpolated = interpolateTrackAtTime(bestRide.trackPoints, ts, toleranceMs);
  if (interpolated) {
    return {
      ride: bestRide,
      lat: interpolated.lat,
      lng: interpolated.lng,
      altitudeM: interpolated.altitudeM,
      capturedAt: ts,
      method: 'timestamp-track',
    };
  }

  if (exif.gpsLat !== null && exif.gpsLng !== null) {
    return {
      ride: bestRide,
      lat: exif.gpsLat,
      lng: exif.gpsLng,
      altitudeM: exif.altitudeM ?? bestRide.maxAltitudeM ?? 0,
      capturedAt: ts,
      method: 'exif-gps',
    };
  }

  const midPt =
    bestRide.trackPoints[Math.floor(bestRide.trackPoints.length / 2)] || {
      lat: -34.6037,
      lng: -58.3816,
      ele: bestRide.maxAltitudeM || 0,
    };

  return {
    ride: bestRide,
    lat: midPt.lat,
    lng: midPt.lng,
    altitudeM: Math.round(midPt.ele || 0),
    capturedAt: ts,
    method: 'ride-midpoint',
  };
}

export function matchPhotoToSingleRide(
  ride: Ride,
  exif: PhotoExifMeta,
  toleranceMs = 15 * 60_000
): RidePhotoMatchResult {
  const interpolated = interpolateTrackAtTime(ride.trackPoints, exif.capturedAt, toleranceMs);
  if (interpolated) {
    return {
      ride,
      lat: interpolated.lat,
      lng: interpolated.lng,
      altitudeM: interpolated.altitudeM,
      capturedAt: exif.capturedAt,
      method: 'timestamp-track',
    };
  }

  if (exif.gpsLat !== null && exif.gpsLng !== null) {
    return {
      ride,
      lat: exif.gpsLat,
      lng: exif.gpsLng,
      altitudeM: exif.altitudeM ?? ride.maxAltitudeM ?? 0,
      capturedAt: exif.capturedAt,
      method: 'exif-gps',
    };
  }

  const midPt =
    ride.trackPoints[Math.floor(ride.trackPoints.length / 2)] || {
      lat: -34.6037,
      lng: -58.3816,
      ele: ride.maxAltitudeM || 0,
    };

  return {
    ride,
    lat: midPt.lat,
    lng: midPt.lng,
    altitudeM: Math.round(midPt.ele || 0),
    capturedAt: exif.capturedAt,
    method: 'ride-midpoint',
  };
}
