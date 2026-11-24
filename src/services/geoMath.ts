import type { Ride, RidePhoto, TrackPoint } from '../types/ride';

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
  let maxSpeedKmh = points[0].spd || 0;

  let anchorEle = points[0].ele;

  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    distanceMeters += haversineMeters(prev.lat, prev.lng, curr.lat, curr.lng);

    if (curr.ele < minAltitudeM) minAltitudeM = curr.ele;
    if (curr.ele > maxAltitudeM) maxAltitudeM = curr.ele;
    if (curr.spd > maxSpeedKmh) maxSpeedKmh = curr.spd;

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
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
