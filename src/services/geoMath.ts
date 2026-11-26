import type { Ride, RidePhoto, TrackPoint } from '../types/ride';
import { saveBlobToDevice } from './nativeMediaExport';

const EARTH_RADIUS_M = 6371000;

export function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

export function computeTrackStats(points: TrackPoint[]): {
  distanceMeters: number;
  elevationGainM: number;
  elevationLossM: number;
  minAltitudeM: number;
  maxAltitudeM: number;
  maxSpeedKmh: number;
} {
  if (points.length === 0) {
    return {
      distanceMeters: 0,
      elevationGainM: 0,
      elevationLossM: 0,
      minAltitudeM: 0,
      maxAltitudeM: 0,
      maxSpeedKmh: 0,
    };
  }

  let distanceMeters = 0;
  let elevationGainM = 0;
  let elevationLossM = 0;
  let minAltitudeM = points[0].ele;
  let maxAltitudeM = points[0].ele;
  let maxSpeedKmh =
    (points[0].spd || 0) <= 85 && (typeof points[0].acc !== 'number' || points[0].acc <= 25)
      ? points[0].spd || 0
      : 0;

  let anchorEle = points[0].ele;

  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    distanceMeters += haversineMeters(prev.lat, prev.lng, curr.lat, curr.lng);

    if (curr.ele < minAltitudeM) minAltitudeM = curr.ele;
    if (curr.ele > maxAltitudeM) maxAltitudeM = curr.ele;
    const reliablePoint = typeof curr.acc !== 'number' || curr.acc <= 25;
    const consistentPoint = prev.spd >= 3 || curr.spd <= 45;
    if (reliablePoint && consistentPoint && curr.spd <= 85 && curr.spd > maxSpeedKmh) {
      maxSpeedKmh = curr.spd;
    }

    // 2.0m hysteresis threshold to avoid GPS elevation micro-noise
    const diff = curr.ele - anchorEle;
    if (diff >= 2.0) {
      elevationGainM += diff;
      anchorEle = curr.ele;
    } else if (diff <= -2.0) {
      elevationLossM += Math.abs(diff);
      anchorEle = curr.ele;
    }
  }

  return {
    distanceMeters: Math.round(distanceMeters),
    elevationGainM: Math.round(elevationGainM),
    elevationLossM: Math.round(elevationLossM),
    minAltitudeM: Math.round(minAltitudeM),
    maxAltitudeM: Math.round(maxAltitudeM),
    maxSpeedKmh: Number(maxSpeedKmh.toFixed(1)),
  };
}

export function downsampleTrack(points: TrackPoint[], maxPoints = 550): TrackPoint[] {
  if (points.length <= maxPoints) return points;
  const result: TrackPoint[] = [];
  const step = (points.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i++) {
    const idx = Math.min(points.length - 1, Math.round(i * step));
    result.push({
      lat: Number(points[idx].lat.toFixed(6)),
      lng: Number(points[idx].lng.toFixed(6)),
      ele: Math.round(points[idx].ele),
      ts: points[idx].ts,
      spd: Number(points[idx].spd.toFixed(1)),
    });
  }
  return result;
}

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}

export function formatDistanceKm(meters: number): string {
  return (meters / 1000).toFixed(2);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildGPX(ride: Ride, photos: RidePhoto[]): string {
  const safeTitle = escapeXml(ride.title);
  const safeRegion = escapeXml(ride.region);
  const isoStart = new Date(ride.startedAt).toISOString();

  const waypointsXml = photos
    .map((p, idx) => {
      const label = escapeXml(p.caption || `Foto #${idx + 1}`);
      return `  <wpt lat="${p.lat.toFixed(6)}" lon="${p.lng.toFixed(6)}">
    <ele>${p.altitudeM.toFixed(1)}</ele>
    <time>${new Date(p.capturedAt).toISOString()}</time>
    <name>${label}</name>
    <desc>Foto geolocalizada MaxBike (${p.altitudeM.toFixed(0)} m)</desc>
  </wpt>`;
    })
    .join('\n');

  const trkptsXml = ride.trackPoints
    .map(
      (pt) => `      <trkpt lat="${pt.lat.toFixed(6)}" lon="${pt.lng.toFixed(6)}">
        <ele>${pt.ele.toFixed(1)}</ele>
        <time>${new Date(pt.ts).toISOString()}</time>
      </trkpt>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="MaxBike GPS Argentina" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${safeTitle}</name>
    <desc>Recorrido en ${safeRegion} · Distancia ${(ride.distanceMeters / 1000).toFixed(2)} km · Desnivel +${ride.elevationGainM} m</desc>
    <time>${isoStart}</time>
  </metadata>
${waypointsXml}
  <trk>
    <name>${safeTitle}</name>
    <type>cycling</type>
    <trkseg>
${trkptsXml}
    </trkseg>
  </trk>
</gpx>`;
}

export function buildKML(ride: Ride, photos: RidePhoto[]): string {
  const safeTitle = escapeXml(ride.title);
  const safeRegion = escapeXml(ride.region);

  const coords = ride.trackPoints
    .map((pt) => `${pt.lng.toFixed(6)},${pt.lat.toFixed(6)},${pt.ele.toFixed(1)}`)
    .join(' ');

  const photoPlacemarks = photos
    .map((p, idx) => {
      const label = escapeXml(p.caption || `Foto GPS #${idx + 1}`);
      const timeStr = new Date(p.capturedAt).toLocaleString('es-AR');
      return `    <Placemark>
      <name>${label}</name>
      <description><![CDATA[<p>Altitud: ${p.altitudeM.toFixed(0)} m · ${escapeXml(timeStr)}</p>]]></description>
      <Point>
        <altitudeMode>absolute</altitudeMode>
        <coordinates>${p.lng.toFixed(6)},${p.lat.toFixed(6)},${p.altitudeM.toFixed(1)}</coordinates>
      </Point>
    </Placemark>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${safeTitle}</name>
    <description>${safeRegion} · ${(ride.distanceMeters / 1000).toFixed(2)} km · Desnivel +${ride.elevationGainM} m</description>
    <Style id="routeLine">
      <LineStyle>
        <color>ff0c58ea</color>
        <width>4</width>
      </LineStyle>
    </Style>
    <Placemark>
      <name>${safeTitle}</name>
      <styleUrl>#routeLine</styleUrl>
      <LineString>
        <tessellate>1</tessellate>
        <altitudeMode>clampToGround</altitudeMode>
        <coordinates>${coords}</coordinates>
      </LineString>
    </Placemark>
${photoPlacemarks}
  </Document>
</kml>`;
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  void saveBlobToDevice(blob, filename, mimeType);
}

/**
 * Estimates active cycling calories (kcal) using speed-based MET + climbing potential energy.
 * Accounts for rider weight, bicycle weight, moving duration, distance, and positive elevation gain.
 */
export function estimateCyclingCalories(
  distanceMeters: number,
  movingSeconds: number,
  elevationGainM: number,
  riderWeightKg = 75,
  bikeWeightKg = 11
): number {
  if (distanceMeters <= 10 && movingSeconds <= 5) return 0;
  const safeRiderKg = Math.max(30, Math.min(200, riderWeightKg || 75));
  const safeBikeKg = Math.max(5, Math.min(40, bikeWeightKg || 11));
  const totalMassKg = safeRiderKg + safeBikeKg;

  const hours = Math.max(movingSeconds, 1) / 3600;
  const distKm = Math.max(0, distanceMeters) / 1000;
  const avgKmh = distKm / Math.max(hours, 1 / 3600);

  // Compendium of Physical Activities MET approximation for road/gravel cycling
  let met = 4.0;
  if (avgKmh >= 32) met = 15.8;
  else if (avgKmh >= 26) met = 12.0;
  else if (avgKmh >= 22) met = 10.0;
  else if (avgKmh >= 19) met = 8.0;
  else if (avgKmh >= 16) met = 6.8;
  else if (avgKmh >= 12) met = 5.2;

  // Base metabolic work scaled lightly by bike mass ratio
  const massFactor = (safeRiderKg + safeBikeKg * 0.35) / safeRiderKg;
  const flatKcal = met * safeRiderKg * hours * massFactor;

  // Climbing mechanical work: m * g * h divided by ~24% human cycling efficiency -> kcal
  const climbKcal = (totalMassKg * 9.81 * Math.max(0, elevationGainM)) / (4184 * 0.24);

  return Math.max(0, Math.round(flatKcal + climbKcal));
}

export function getSpeedColorHex(speedKmh: number): string {
  if (speedKmh < 12) return '#38BDF8'; // Sky blue (slow / climbing)
  if (speedKmh < 20) return '#22C55E'; // Emerald (cruising)
  if (speedKmh < 28) return '#EAB308'; // Amber-yellow (fast)
  if (speedKmh < 36) return '#F97316'; // Orange (tempo)
  return '#EF4444'; // Crimson (sprint / descent)
}

export function getGradeColorHex(gradePct: number): string {
  if (gradePct <= -4) return '#0EA5E9'; // Steep descent
  if (gradePct <= -1.2) return '#38BDF8'; // Mild descent
  if (gradePct < 2.0) return '#22C55E'; // Flat
  if (gradePct < 5.5) return '#F59E0B'; // Moderate climb
  if (gradePct < 9.0) return '#F97316'; // Hard climb
  return '#EF4444'; // Steep climb
}

export interface ColoredTrackFeatureCollection {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    properties: {
      color: string;
      speedKmh: number;
      gradePct: number;
    };
    geometry: {
      type: 'LineString';
      coordinates: [number, number][];
    };
  }>;
}

export function buildColoredTrackGeoJson(
  points: TrackPoint[],
  mode: 'solid' | 'speed' | 'grade',
  solidColor = '#EA580C'
): ColoredTrackFeatureCollection {
  if (points.length < 2) {
    return { type: 'FeatureCollection', features: [] };
  }

  if (mode === 'solid') {
    return {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { color: solidColor, speedKmh: 0, gradePct: 0 },
          geometry: {
            type: 'LineString',
            coordinates: points.map((p) => [p.lng, p.lat]),
          },
        },
      ],
    };
  }

  // Group consecutive segments sharing the exact same color bucket so MapLibre stays super fast
  const features: ColoredTrackFeatureCollection['features'] = [];
  let currentColor = '';
  let currentCoords: [number, number][] = [];
  let currentSpd = 0;
  let currentGrade = 0;

  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const segDist = haversineMeters(prev.lat, prev.lng, curr.lat, curr.lng);
    const dtSec = Math.max(0.5, (curr.ts - prev.ts) / 1000);
    const segSpeed = curr.spd > 0 ? curr.spd : Math.min(75, (segDist / dtSec) * 3.6);
    const segGrade = segDist >= 8 ? Math.max(-25, Math.min(25, ((curr.ele - prev.ele) / segDist) * 100)) : 0;

    const color = mode === 'speed' ? getSpeedColorHex(segSpeed) : getGradeColorHex(segGrade);

    if (color === currentColor && currentCoords.length > 0) {
      currentCoords.push([curr.lng, curr.lat]);
    } else {
      if (currentCoords.length >= 2) {
        features.push({
          type: 'Feature',
          properties: { color: currentColor, speedKmh: currentSpd, gradePct: currentGrade },
          geometry: { type: 'LineString', coordinates: currentCoords },
        });
      }
      currentColor = color;
      currentSpd = segSpeed;
      currentGrade = segGrade;
      currentCoords = [
        [prev.lng, prev.lat],
        [curr.lng, curr.lat],
      ];
    }
  }

  if (currentCoords.length >= 2) {
    features.push({
      type: 'Feature',
      properties: { color: currentColor, speedKmh: currentSpd, gradePct: currentGrade },
      geometry: { type: 'LineString', coordinates: currentCoords },
    });
  }

  return { type: 'FeatureCollection', features };
}

export function computeBearingDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLambda = toRad(lng2 - lng1);
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const brng = (Math.atan2(y, x) * 180) / Math.PI;
  return ((brng % 360) + 360) % 360;
}

export function cardinalDirectionEs(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  const norm = ((deg % 360) + 360) % 360;
  return dirs[Math.round(norm / 45) % 8];
}

export interface RelativeWindInfo {
  status: 'calm' | 'headwind' | 'tailwind' | 'crosswind' | 'stationary';
  label: string;
  windKmh: number;
  effectiveComponentKmh: number;
  arrowRotationDeg: number; // 0 = arrow pointing UP (pushing rider forward / North when stationary)
  fromCardinal: string;
}

/**
 * Computes wind relative to rider heading (meteorological windFromDeg = direction wind blows FROM).
 * If headingDeg is null (rider stationary), returns ambient wind arrow relative to North.
 */
export function computeRelativeWind(
  headingDeg: number | null,
  windFromDeg: number,
  windKmh: number
): RelativeWindInfo {
  const speed = Math.max(0, Math.round(windKmh));
  const fromCardinal = cardinalDirectionEs(windFromDeg);
  const windBlowingToDeg = ((windFromDeg + 180) % 360 + 360) % 360;

  if (speed < 4) {
    return {
      status: 'calm',
      label: 'Viento calmo',
      windKmh: speed,
      effectiveComponentKmh: 0,
      arrowRotationDeg: windBlowingToDeg,
      fromCardinal,
    };
  }

  if (headingDeg === null || !Number.isFinite(headingDeg)) {
    return {
      status: 'stationary',
      label: `Viento ${fromCardinal}`,
      windKmh: speed,
      effectiveComponentKmh: speed,
      arrowRotationDeg: windBlowingToDeg,
      fromCardinal,
    };
  }

  const relFromDeg = ((windFromDeg - headingDeg) % 360 + 360) % 360;
  const relRad = toRad(relFromDeg);
  // Positive = headwind into face, Negative = tailwind pushing from behind
  const headComponent = Math.round(speed * Math.cos(relRad));
  const crossComponent = Math.round(Math.abs(speed * Math.sin(relRad)));
  // Arrow shows direction the wind flows relative to rider nose pointing UP (0°)
  const arrowRotationDeg = ((windBlowingToDeg - headingDeg) % 360 + 360) % 360;

  const threshold = Math.max(4, speed * 0.35);
  if (headComponent >= threshold) {
    return {
      status: 'headwind',
      label: 'En contra',
      windKmh: speed,
      effectiveComponentKmh: headComponent,
      arrowRotationDeg,
      fromCardinal,
    };
  }
  if (headComponent <= -threshold) {
    return {
      status: 'tailwind',
      label: 'A favor',
      windKmh: speed,
      effectiveComponentKmh: Math.abs(headComponent),
      arrowRotationDeg,
      fromCardinal,
    };
  }

  return {
    status: 'crosswind',
    label: 'Cruzado',
    windKmh: speed,
    effectiveComponentKmh: crossComponent || speed,
    arrowRotationDeg,
    fromCardinal,
  };
}


