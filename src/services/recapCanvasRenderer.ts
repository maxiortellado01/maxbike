import type { Ride } from '../types/ride';
import { formatDistanceKm, formatDuration } from './geoMath';
import type { RecapFrameState, RecapTimelinePlan } from './recapTimeline';

export type RecapHudStyleId =
  | 'relive-classic'
  | 'cinematic-clean'
  | 'pro-telemetry'
  | 'floating-chips'
  | 'retro-digital'
  | 'sport-poster';

export type RecapAccentId = 'orange' | 'sky' | 'emerald' | 'rose' | 'white';

export type RecapMetricKey =
  | 'distance'
  | 'speed'
  | 'avgSpeed'
  | 'maxSpeed'
  | 'altitude'
  | 'elevationGain'
  | 'grade'
  | 'time'
  | 'calories';

export interface RecapOverlayConfig {
  hudStyle: RecapHudStyleId;
  accent: RecapAccentId;
  metrics: RecapMetricKey[];
  showElevationProfile: boolean;
  showCallouts: boolean;
  showHeader: boolean;
  showIntro: boolean;
  showOutro: boolean;
  customTitle: string;
  customSubtitle: string;
}

export interface RecapHudStyleMeta {
  id: RecapHudStyleId;
  name: string;
  subtitle: string;
}

export const RECAP_HUD_STYLES: RecapHudStyleMeta[] = [
  { id: 'relive-classic', name: 'Relive Clásico', subtitle: 'Panel oscuro y perfil en vivo' },
  { id: 'cinematic-clean', name: 'Cine Minimal', subtitle: 'Números grandes sin cajas' },
  { id: 'pro-telemetry', name: 'Cockpit Pro', subtitle: 'Velocímetro circular estilo TV' },
  { id: 'floating-chips', name: 'Tarjetas Flotantes', subtitle: 'Bloques sueltos, más mapa 3D' },
  { id: 'retro-digital', name: 'Casio Digital', subtitle: 'Pantalla reloj deportivo LCD' },
  { id: 'sport-poster', name: 'Editorial Sport', subtitle: 'Franja deportiva alto contraste' },
];

export interface RecapAccentPalette {
  id: RecapAccentId;
  name: string;
  primary: string;
  secondary: string;
  softFill: string;
  border: string;
  routeHex: string;
}

export const RECAP_ACCENTS: RecapAccentPalette[] = [
  {
    id: 'orange',
    name: 'Naranja',
    primary: '#FB923C',
    secondary: '#38BDF8',
    softFill: 'rgba(251, 146, 60, 0.45)',
    border: 'rgba(251, 146, 60, 0.5)',
    routeHex: '#EA580C',
  },
  {
    id: 'sky',
    name: 'Celeste',
    primary: '#38BDF8',
    secondary: '#A78BFA',
    softFill: 'rgba(56, 189, 248, 0.45)',
    border: 'rgba(56, 189, 248, 0.55)',
    routeHex: '#0284C7',
  },
  {
    id: 'emerald',
    name: 'Verde',
    primary: '#34D399',
    secondary: '#FBBF24',
    softFill: 'rgba(52, 211, 153, 0.45)',
    border: 'rgba(52, 211, 153, 0.5)',
    routeHex: '#059669',
  },
  {
    id: 'rose',
    name: 'Rojo',
    primary: '#FB7185',
    secondary: '#FDBA74',
    softFill: 'rgba(251, 113, 133, 0.45)',
    border: 'rgba(251, 113, 133, 0.5)',
    routeHex: '#E11D48',
  },
  {
    id: 'white',
    name: 'Blanco',
    primary: '#FFFFFF',
    secondary: '#CBD5E1',
    softFill: 'rgba(248, 250, 252, 0.35)',
    border: 'rgba(248, 250, 252, 0.45)',
    routeHex: '#F97316',
  },
];

export const RECAP_METRICS: Array<{
  key: RecapMetricKey;
  label: string;
  shortLabel: string;
  unit: string;
}> = [
  { key: 'distance', label: 'Distancia', shortLabel: 'DISTANCIA', unit: 'km' },
  { key: 'speed', label: 'Velocidad', shortLabel: 'VELOCIDAD', unit: 'km/h' },
  { key: 'avgSpeed', label: 'Vel. promedio', shortLabel: 'PROMEDIO', unit: 'km/h' },
  { key: 'maxSpeed', label: 'Vel. máxima', shortLabel: 'VEL. MÁX', unit: 'km/h' },
  { key: 'altitude', label: 'Altitud', shortLabel: 'ALTITUD', unit: 'm' },
  { key: 'elevationGain', label: 'Desnivel +', shortLabel: 'DESNIVEL', unit: 'm' },
  { key: 'grade', label: 'Pendiente', shortLabel: 'PENDIENTE', unit: '%' },
  { key: 'time', label: 'Tiempo', shortLabel: 'TIEMPO', unit: '' },
  { key: 'calories', label: 'Calorías', shortLabel: 'CALORÍAS', unit: 'kcal' },
];

export interface RecapDataPreset {
  id: string;
  name: string;
  subtitle: string;
  hudStyle: RecapHudStyleId;
  accent: RecapAccentId;
  metrics: RecapMetricKey[];
  showElevationProfile: boolean;
  showCallouts: boolean;
}

export const RECAP_DATA_PRESETS: RecapDataPreset[] = [
  {
    id: 'classic',
    name: 'Relive Completo',
    subtitle: 'Km, velocidad, altitud y tiempo',
    hudStyle: 'relive-classic',
    accent: 'orange',
    metrics: ['distance', 'speed', 'altitude', 'time'],
    showElevationProfile: true,
    showCallouts: true,
  },
  {
    id: 'racer',
    name: 'Velocista Pro',
    subtitle: 'Velocímetro, máx, prom y km',
    hudStyle: 'pro-telemetry',
    accent: 'sky',
    metrics: ['distance', 'avgSpeed', 'maxSpeed', 'time'],
    showElevationProfile: true,
    showCallouts: true,
  },
  {
    id: 'climber',
    name: 'Escalador',
    subtitle: 'Km, altitud, desnivel + y %',
    hudStyle: 'floating-chips',
    accent: 'emerald',
    metrics: ['distance', 'altitude', 'elevationGain', 'grade'],
    showElevationProfile: true,
    showCallouts: true,
  },
  {
    id: 'minimal',
    name: 'Cine Limpio',
    subtitle: 'Solo distancia y velocidad',
    hudStyle: 'cinematic-clean',
    accent: 'white',
    metrics: ['distance', 'speed'],
    showElevationProfile: false,
    showCallouts: false,
  },
  {
    id: 'retro',
    name: 'Retro Casio',
    subtitle: 'Digital clásico + calorías',
    hudStyle: 'retro-digital',
    accent: 'orange',
    metrics: ['distance', 'speed', 'time', 'calories'],
    showElevationProfile: true,
    showCallouts: true,
  },
];

export function getAccentPalette(id: RecapAccentId): RecapAccentPalette {
  return RECAP_ACCENTS.find((a) => a.id === id) ?? RECAP_ACCENTS[0];
}

export function createDefaultOverlayConfig(ride: Ride): RecapOverlayConfig {
  return {
    hudStyle: 'relive-classic',
    accent: 'orange',
    metrics: ['distance', 'speed', 'altitude', 'time'],
    showElevationProfile: true,
    showCallouts: true,
    showHeader: true,
    showIntro: true,
    showOutro: true,
    customTitle: ride.title,
    customSubtitle: '',
  };
}

interface ResolvedMetric {
  key: RecapMetricKey;
  label: string;
  value: string;
  unit: string;
  color: string;
}

function resolveMetricValue(
  key: RecapMetricKey,
  frame: RecapFrameState,
  palette: RecapAccentPalette,
  caloriesKcal: number
): ResolvedMetric {
  switch (key) {
    case 'distance':
      return {
        key,
        label: 'DISTANCIA',
        value: formatDistanceKm(frame.liveDistanceM),
        unit: 'km',
        color: palette.primary,
      };
    case 'speed':
      return {
        key,
        label: 'VELOCIDAD',
        value: frame.liveSpeedKmh.toFixed(1),
        unit: 'km/h',
        color: palette.secondary,
      };
    case 'avgSpeed':
      return {
        key,
        label: 'PROMEDIO',
        value: frame.liveAvgSpeedKmh.toFixed(1),
        unit: 'km/h',
        color: '#E2E8F0',
      };
    case 'maxSpeed':
      return {
        key,
        label: 'VEL. MÁX',
        value: frame.liveMaxSpeedKmh.toFixed(1),
        unit: 'km/h',
        color: palette.primary,
      };
    case 'altitude':
      return {
        key,
        label: 'ALTITUD',
        value: `${frame.liveAltitudeM}`,
        unit: 'm',
        color: '#F8FAFC',
      };
    case 'elevationGain':
      return {
        key,
        label: 'DESNIVEL',
        value: `+${frame.liveElevationGainM}`,
        unit: 'm',
        color: '#34D399',
      };
    case 'grade': {
      const sign = frame.liveGradePct > 0.4 ? '+' : '';
      return {
        key,
        label: 'PENDIENTE',
        value: `${sign}${frame.liveGradePct.toFixed(1)}`,
        unit: '%',
        color: frame.liveGradePct >= 4 ? '#FB7185' : frame.liveGradePct <= -3 ? '#38BDF8' : '#F8FAFC',
      };
    }
    case 'calories':
      return {
        key,
        label: 'CALORÍAS',
        value: `${Math.round(caloriesKcal * frame.routeProgress)}`,
        unit: 'kcal',
        color: '#FBBF24',
      };
    case 'time':
    default:
      return {
        key: 'time',
        label: 'TIEMPO',
        value: formatDuration(frame.liveMovingSec),
        unit: '',
        color: '#F8FAFC',
      };
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawMaxBikeEmblem(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  accentHex = '#FB923C'
): void {
  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, size * 0.24);
  ctx.fillStyle = '#090E17';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = Math.max(1.2, size * 0.03);
  ctx.stroke();

  const scale = size / 512;
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.arc(164, 288, 64, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(348, 288, 64, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 18;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(164, 288);
  ctx.lineTo(242, 288);
  ctx.lineTo(314, 194);
  ctx.lineTo(216, 194);
  ctx.closePath();
  ctx.moveTo(242, 288);
  ctx.lineTo(206, 160);
  ctx.moveTo(310, 182);
  ctx.lineTo(348, 288);
  ctx.stroke();

  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = 16;
  ctx.beginPath();
  ctx.moveTo(310, 182);
  ctx.lineTo(305, 158);
  ctx.lineTo(336, 158);
  ctx.bezierCurveTo(366, 158, 368, 206, 336, 206);
  ctx.lineTo(322, 206);
  ctx.stroke();

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 17;
  ctx.beginPath();
  ctx.moveTo(178, 160);
  ctx.lineTo(224, 160);
  ctx.stroke();

  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.arc(242, 288, 16, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#38BDF8';
  ctx.beginPath();
  ctx.arc(164, 288, 11, 0, Math.PI * 2);
  ctx.arc(348, 288, 11, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawFallbackTopoBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  plan: RecapTimelinePlan,
  frame: RecapFrameState,
  accentHex: string
): void {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#0B1220');
  grad.addColorStop(0.5, '#101B2E');
  grad.addColorStop(1, '#090E17');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
  ctx.lineWidth = 1;
  const grid = 64;
  for (let gx = 0; gx < w; gx += grid) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
    ctx.stroke();
  }
  for (let gy = 0; gy < h; gy += grid) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }

  const pts = plan.points;
  if (pts.length < 2) return;
  let minLat = pts[0].lat;
  let maxLat = pts[0].lat;
  let minLng = pts[0].lng;
  let maxLng = pts[0].lng;
  for (const p of pts) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
  }
  const spanLng = Math.max(0.001, maxLng - minLng);
  const spanLat = Math.max(0.001, maxLat - minLat);
  const padX = w * 0.14;
  const padY = h * 0.24;
  const boxW = w - padX * 2;
  const boxH = h - padY * 2;
  const scale = Math.min(boxW / spanLng, boxH / spanLat);
  const offX = (w - spanLng * scale) / 2;
  const offY = (h - spanLat * scale) / 2;

  const project = (lng: number, lat: number): [number, number] => [
    offX + (lng - minLng) * scale,
    h - (offY + (lat - minLat) * scale),
  ];

  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach((p, idx) => {
    const [px, py] = project(p.lng, p.lat);
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.stroke();

  const maxIdx = Math.max(1, Math.min(pts.length - 1, frame.currentTrackIndex + 1));
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 11;
  ctx.beginPath();
  for (let i = 0; i <= maxIdx; i++) {
    const [px, py] = project(pts[i].lng, pts[i].lat);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 6;
  ctx.stroke();

  const [cx, cy] = project(frame.currentPoint.lng, frame.currentPoint.lat);
  ctx.fillStyle = '#38BDF8';
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawTruncatedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number
): void {
  if (ctx.measureText(text).width <= maxWidth) {
    ctx.fillText(text, x, y);
    return;
  }
  let clipped = text;
  while (clipped.length > 2 && ctx.measureText(`${clipped}…`).width > maxWidth) {
    clipped = clipped.slice(0, -1);
  }
  ctx.fillText(`${clipped}…`, x, y);
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;
  const scale = Math.max(w / iw, h / ih);
  const sw = w / scale;
  const sh = h / scale;
  const sx = (iw - sw) / 2;
  const sy = (ih - sh) / 2;
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function drawMiniElevationProfile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  plan: RecapTimelinePlan,
  routeProgress: number,
  strokeHex: string,
  fillTopColor: string,
  ghostStroke = 'rgba(148, 163, 184, 0.36)'
): void {
  const pts = plan.points;
  if (pts.length < 2) return;
  const eleSpan = Math.max(10, plan.maxEle - plan.minEle);
  const sampleCount = Math.min(64, pts.length);

  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.stroke();

  const coords: [number, number][] = [];
  for (let i = 0; i < sampleCount; i++) {
    const idx = Math.min(pts.length - 1, Math.round((i / (sampleCount - 1)) * (pts.length - 1)));
    const norm = (pts[idx].ele - plan.minEle) / eleSpan;
    const px = x + (i / (sampleCount - 1)) * w;
    const py = y + h - 4 - norm * (h - 10);
    coords.push([px, py]);
  }

  ctx.beginPath();
  coords.forEach(([px, py], i) => {
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.strokeStyle = ghostStroke;
  ctx.lineWidth = 2;
  ctx.stroke();

  const clipW = Math.max(2, w * routeProgress);
  ctx.beginPath();
  ctx.rect(x, y - 4, clipW, h + 8);
  ctx.clip();

  const fillGrad = ctx.createLinearGradient(0, y, 0, y + h);
  fillGrad.addColorStop(0, fillTopColor);
  fillGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.beginPath();
  ctx.moveTo(x, y + h);
  coords.forEach(([px, py]) => ctx.lineTo(px, py));
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
  ctx.fillStyle = fillGrad;
  ctx.fill();

  ctx.beginPath();
  coords.forEach(([px, py], i) => {
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.strokeStyle = strokeHex;
  ctx.lineWidth = 2.6;
  ctx.stroke();

  ctx.restore();
}

function drawSpeedometerGauge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  speedKmh: number,
  maxScaleKmh: number,
  palette: RecapAccentPalette
): void {
  const startAngle = Math.PI * 0.78;
  const sweep = Math.PI * 1.44;
  const ratio = Math.max(0, Math.min(1, speedKmh / Math.max(30, maxScaleKmh)));
  const activeEnd = startAngle + sweep * ratio;

  ctx.save();
  // Dark gauge backing
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 8, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(9, 14, 23, 0.88)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Track arc
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 4, startAngle, startAngle + sweep);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Active speed arc
  if (ratio > 0.01) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 4, startAngle, activeEnd);
    ctx.strokeStyle = palette.primary;
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // Value text
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${Math.round(radius * 0.56)}px "JetBrains Mono", monospace`;
  ctx.fillText(speedKmh.toFixed(1), cx, cy + 8);

  ctx.fillStyle = '#94A3B8';
  ctx.font = `700 ${Math.round(radius * 0.22)}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillText('KM/H', cx, cy + radius * 0.44);
  ctx.restore();
}

function drawHudReliveClassic(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pad: number,
  isPortrait: boolean,
  metrics: ResolvedMetric[],
  config: RecapOverlayConfig,
  palette: RecapAccentPalette,
  plan: RecapTimelinePlan,
  frame: RecapFrameState,
  ride: Ride
): void {
  if (metrics.length === 0 && !config.showElevationProfile) return;

  const hasElev = config.showElevationProfile;
  const hudH = isPortrait
    ? metrics.length === 0
      ? 104
      : hasElev
        ? 192
        : 108
    : 134;
  const hudW = w - pad * 2;
  const hudX = pad;
  const hudY = h - pad - hudH;

  ctx.save();
  drawRoundedRect(ctx, hudX, hudY, hudW, hudH, 24);
  ctx.fillStyle = 'rgba(9, 14, 23, 0.85)';
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  if (isPortrait) {
    if (metrics.length > 0) {
      const colW = (hudW - 36) / metrics.length;
      const valFont = metrics.length <= 2 ? 32 : metrics.length === 3 ? 27 : 23;
      metrics.forEach((st, idx) => {
        const sx = hudX + 18 + idx * colW;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#94A3B8';
        ctx.font = '700 11px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(st.label, sx, hudY + 30);

        ctx.fillStyle = st.color;
        ctx.font = `800 ${st.key === 'time' && metrics.length >= 4 ? 19 : valFont}px "JetBrains Mono", monospace`;
        drawTruncatedText(ctx, st.value, sx, hudY + 64, colW - 8);

        if (st.unit) {
          ctx.fillStyle = '#CBD5E1';
          ctx.font = '600 12px "Plus Jakarta Sans", system-ui, sans-serif';
          ctx.fillText(st.unit, sx, hudY + 83);
        }
      });
    }
    if (hasElev) {
      const elevY = metrics.length > 0 ? hudY + 102 : hudY + 20;
      const elevH = metrics.length > 0 ? 70 : 66;
      drawMiniElevationProfile(
        ctx,
        hudX + 18,
        elevY,
        hudW - 36,
        elevH,
        plan,
        frame.routeProgress,
        palette.primary,
        palette.softFill
      );
    }
  } else {
    const statsAreaW = hasElev ? hudW * 0.62 : hudW - 24;
    if (metrics.length > 0) {
      const colW = (statsAreaW - 24) / metrics.length;
      const valFont = metrics.length <= 2 ? 36 : metrics.length === 3 ? 32 : 28;
      metrics.forEach((st, idx) => {
        const sx = hudX + 24 + idx * colW;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#94A3B8';
        ctx.font = '700 12px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(st.label, sx, hudY + 36);

        ctx.fillStyle = st.color;
        ctx.font = `800 ${st.key === 'time' && metrics.length >= 4 ? 23 : valFont}px "JetBrains Mono", monospace`;
        drawTruncatedText(ctx, st.value, sx, hudY + 76, colW - 10);

        if (st.unit) {
          ctx.fillStyle = '#CBD5E1';
          ctx.font = '600 13px "Plus Jakarta Sans", system-ui, sans-serif';
          ctx.fillText(st.unit, sx, hudY + 98);
        }
      });
    }
    if (hasElev) {
      const elevX = metrics.length > 0 ? hudX + statsAreaW + 14 : hudX + 24;
      const elevW = metrics.length > 0 ? hudW - statsAreaW - 36 : hudW - 48;
      ctx.fillStyle = '#94A3B8';
      ctx.font = '700 11px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(`PERFIL DE ALTITUD (+${ride.elevationGainM} m)`, elevX, hudY + 30);
      drawMiniElevationProfile(
        ctx,
        elevX,
        hudY + 42,
        elevW,
        74,
        plan,
        frame.routeProgress,
        palette.primary,
        palette.softFill
      );
    }
  }
  ctx.restore();
}

function drawHudCinematicClean(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pad: number,
  isPortrait: boolean,
  metrics: ResolvedMetric[],
  config: RecapOverlayConfig,
  palette: RecapAccentPalette,
  plan: RecapTimelinePlan,
  frame: RecapFrameState
): void {
  if (metrics.length === 0 && !config.showElevationProfile) return;

  ctx.save();
  // Clean unboxed typography directly over the dark bottom scrim
  const baseY = h - pad - (config.showElevationProfile ? 68 : 14);
  if (metrics.length > 0) {
    const innerW = w - pad * 2;
    const colW = innerW / metrics.length;
    const bigSize = isPortrait
      ? metrics.length <= 2
        ? 44
        : metrics.length === 3
          ? 34
          : 26
      : metrics.length <= 2
        ? 50
        : 36;

    metrics.forEach((st, idx) => {
      const sx = pad + idx * colW;
      // Subtle vertical hairline divider between metrics
      if (idx > 0) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sx - 8, baseY - bigSize - 18);
        ctx.lineTo(sx - 8, baseY + 6);
        ctx.stroke();
      }

      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
      ctx.font = '600 13px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(st.label, sx + 4, baseY - bigSize - 4);

      ctx.fillStyle = idx === 0 ? palette.primary : '#FFFFFF';
      ctx.font = `800 ${st.key === 'time' && metrics.length >= 4 ? Math.max(20, bigSize - 5) : bigSize}px Outfit, system-ui, sans-serif`;
      const combined = st.unit ? `${st.value} ${st.unit}` : st.value;
      drawTruncatedText(ctx, combined, sx + 4, baseY, colW - 14);
    });
  }

  if (config.showElevationProfile) {
    drawMiniElevationProfile(
      ctx,
      pad,
      h - pad - 48,
      w - pad * 2,
      44,
      plan,
      frame.routeProgress,
      palette.primary,
      palette.softFill,
      'rgba(255, 255, 255, 0.22)'
    );
  }
  ctx.restore();
}

function drawHudProTelemetry(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pad: number,
  isPortrait: boolean,
  metrics: ResolvedMetric[],
  config: RecapOverlayConfig,
  palette: RecapAccentPalette,
  plan: RecapTimelinePlan,
  frame: RecapFrameState,
  ride: Ride
): void {
  const gaugeR = isPortrait ? 62 : 56;
  const gaugeCx = pad + gaugeR + 10;
  const gaugeCy = h - pad - gaugeR - 10;
  const maxGaugeScale = Math.max(40, Math.ceil((ride.maxSpeedKmh + 8) / 10) * 10);

  // Draw live speedometer arc gauge on bottom-left
  drawSpeedometerGauge(ctx, gaugeCx, gaugeCy, gaugeR, frame.liveSpeedKmh, maxGaugeScale, palette);

  // Remaining metrics + elevation in sleek cockpit bar to the right of the gauge
  const otherMetrics = metrics.filter((m) => m.key !== 'speed');
  const displayMetrics = otherMetrics.length > 0 ? otherMetrics : metrics;

  const panelX = gaugeCx + gaugeR + 24;
  const panelW = w - pad - panelX;
  const panelH = gaugeR * 2 + 16;
  const panelY = gaugeCy - gaugeR - 8;

  if (panelW > 140) {
    ctx.save();
    drawRoundedRect(ctx, panelX, panelY, panelW, panelH, 20);
    ctx.fillStyle = 'rgba(9, 14, 23, 0.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const cols = Math.min(isPortrait ? 2 : 4, Math.max(1, displayMetrics.length));
    const shown = displayMetrics.slice(0, isPortrait ? 4 : 4);
    const cellW = (panelW - 28) / cols;
    const rows = Math.ceil(shown.length / cols);
    const hasElev = config.showElevationProfile && (!isPortrait || rows === 1);

    shown.forEach((st, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const sx = panelX + 16 + col * cellW;
      const sy = panelY + 24 + row * 62;

      ctx.textAlign = 'left';
      ctx.fillStyle = '#94A3B8';
      ctx.font = '700 10px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(st.label, sx, sy);

      ctx.fillStyle = st.color;
      ctx.font = `800 ${isPortrait ? 22 : 26}px "JetBrains Mono", monospace`;
      const txt = st.unit ? `${st.value} ${st.unit}` : st.value;
      drawTruncatedText(ctx, txt, sx, sy + 28, cellW - 8);
    });

    if (hasElev) {
      const elevY = panelY + panelH - 46;
      drawMiniElevationProfile(
        ctx,
        panelX + 16,
        elevY,
        panelW - 32,
        34,
        plan,
        frame.routeProgress,
        palette.primary,
        palette.softFill
      );
    }
    ctx.restore();
  }
}

function drawHudFloatingChips(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pad: number,
  isPortrait: boolean,
  metrics: ResolvedMetric[],
  config: RecapOverlayConfig,
  palette: RecapAccentPalette,
  plan: RecapTimelinePlan,
  frame: RecapFrameState
): void {
  if (metrics.length === 0 && !config.showElevationProfile) return;

  ctx.save();
  const elevH = config.showElevationProfile ? 52 : 0;
  const chipGap = 10;
  const chipH = isPortrait ? 82 : 84;
  const chipsY = h - pad - chipH - (elevH > 0 ? elevH + 12 : 0);

  if (metrics.length > 0) {
    const totalW = w - pad * 2;
    const chipW = (totalW - chipGap * (metrics.length - 1)) / metrics.length;
    metrics.forEach((st, idx) => {
      const cx = pad + idx * (chipW + chipGap);
      drawRoundedRect(ctx, cx, chipsY, chipW, chipH, 18);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
      ctx.fill();
      ctx.strokeStyle = idx === 0 ? palette.border : 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#94A3B8';
      ctx.font = '700 10px "Plus Jakarta Sans", system-ui, sans-serif';
      drawTruncatedText(ctx, st.label, cx + chipW / 2, chipsY + 24, chipW - 12);

      ctx.fillStyle = st.color;
      const valFont = metrics.length >= 4 && isPortrait ? 20 : 25;
      ctx.font = `800 ${valFont}px "JetBrains Mono", monospace`;
      drawTruncatedText(ctx, st.value, cx + chipW / 2, chipsY + 54, chipW - 12);

      if (st.unit) {
        ctx.fillStyle = '#CBD5E1';
        ctx.font = '600 11px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(st.unit, cx + chipW / 2, chipsY + 72);
      }
    });
  }

  if (config.showElevationProfile) {
    const ey = h - pad - elevH;
    drawRoundedRect(ctx, pad, ey, w - pad * 2, elevH, 16);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    drawMiniElevationProfile(
      ctx,
      pad + 14,
      ey + 8,
      w - pad * 2 - 28,
      elevH - 16,
      plan,
      frame.routeProgress,
      palette.primary,
      palette.softFill
    );
  }
  ctx.restore();
}

function drawHudRetroDigital(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pad: number,
  isPortrait: boolean,
  metrics: ResolvedMetric[],
  config: RecapOverlayConfig,
  plan: RecapTimelinePlan,
  frame: RecapFrameState
): void {
  if (metrics.length === 0 && !config.showElevationProfile) return;

  const hasElev = config.showElevationProfile;
  const outerH = isPortrait ? (hasElev ? 186 : 114) : 130;
  const outerW = w - pad * 2;
  const outerX = pad;
  const outerY = h - pad - outerH;

  ctx.save();
  // Dark Casio G-Shock matte bezel
  drawRoundedRect(ctx, outerX, outerY, outerW, outerH, 18);
  ctx.fillStyle = '#14171A';
  ctx.fill();
  ctx.strokeStyle = '#3F464F';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Inner classic Casio LCD screen
  const inset = 10;
  const lcdX = outerX + inset;
  const lcdY = outerY + inset;
  const lcdW = outerW - inset * 2;
  const lcdH = outerH - inset * 2;

  drawRoundedRect(ctx, lcdX, lcdY, lcdW, lcdH, 10);
  ctx.fillStyle = '#9EA890';
  ctx.fill();
  ctx.strokeStyle = '#4B5343';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Top micro digital header inside LCD
  ctx.fillStyle = '#1A2118';
  ctx.font = '700 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('MAXBIKE · CHRONO GPS', lcdX + 12, lcdY + 17);
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.round(frame.routeProgress * 100)}%`, lcdX + lcdW - 12, lcdY + 17);

  ctx.strokeStyle = 'rgba(26, 33, 24, 0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(lcdX + 10, lcdY + 23);
  ctx.lineTo(lcdX + lcdW - 10, lcdY + 23);
  ctx.stroke();

  if (metrics.length > 0) {
    const areaW = !isPortrait && hasElev ? lcdW * 0.64 : lcdW - 16;
    const colW = areaW / metrics.length;
    metrics.forEach((st, idx) => {
      const sx = lcdX + 12 + idx * colW;
      if (idx > 0) {
        ctx.strokeStyle = 'rgba(26, 33, 24, 0.25)';
        ctx.beginPath();
        ctx.moveTo(sx - 6, lcdY + 28);
        ctx.lineTo(sx - 6, lcdY + (isPortrait && hasElev ? 92 : lcdH - 10));
        ctx.stroke();
      }
      ctx.textAlign = 'left';
      ctx.fillStyle = '#2B3527';
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.fillText(st.label, sx, lcdY + 40);

      ctx.fillStyle = '#111610';
      const valFont = isPortrait ? (metrics.length >= 4 ? 21 : 27) : 28;
      ctx.font = `800 ${valFont}px "JetBrains Mono", monospace`;
      drawTruncatedText(ctx, st.value, sx, lcdY + 72, colW - 10);

      if (st.unit) {
        ctx.fillStyle = '#2B3527';
        ctx.font = '700 11px "JetBrains Mono", monospace';
        ctx.fillText(st.unit.toUpperCase(), sx, lcdY + 89);
      }
    });
  }

  if (hasElev) {
    if (isPortrait) {
      drawMiniElevationProfile(
        ctx,
        lcdX + 12,
        lcdY + 100,
        lcdW - 24,
        lcdH - 108,
        plan,
        frame.routeProgress,
        '#111610',
        'rgba(17, 22, 16, 0.3)',
        'rgba(17, 22, 16, 0.18)'
      );
    } else {
      const ex = lcdX + lcdW * 0.66;
      const ew = lcdW * 0.34 - 14;
      drawMiniElevationProfile(
        ctx,
        ex,
        lcdY + 34,
        ew,
        lcdH - 44,
        plan,
        frame.routeProgress,
        '#111610',
        'rgba(17, 22, 16, 0.3)',
        'rgba(17, 22, 16, 0.18)'
      );
    }
  }
  ctx.restore();
}

function drawHudSportPoster(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pad: number,
  isPortrait: boolean,
  metrics: ResolvedMetric[],
  config: RecapOverlayConfig,
  palette: RecapAccentPalette,
  plan: RecapTimelinePlan,
  frame: RecapFrameState
): void {
  if (metrics.length === 0 && !config.showElevationProfile) return;

  const hasElev = config.showElevationProfile;
  const barH = isPortrait ? (hasElev ? 176 : 104) : 122;
  const barX = pad;
  const barW = w - pad * 2;
  const barY = h - pad - barH;

  ctx.save();
  // Crisp high-contrast white editorial sport strip with colored top ribbon
  drawRoundedRect(ctx, barX, barY, barW, barH, 16);
  ctx.fillStyle = 'rgba(248, 250, 252, 0.94)';
  ctx.fill();

  // Top bold accent stripe
  ctx.save();
  drawRoundedRect(ctx, barX, barY, barW, barH, 16);
  ctx.clip();
  ctx.fillStyle = palette.primary === '#FFFFFF' ? '#0F172A' : palette.primary;
  ctx.fillRect(barX, barY, barW, 8);
  ctx.restore();

  if (metrics.length > 0) {
    const statsW = !isPortrait && hasElev ? barW * 0.64 : barW - 24;
    const colW = statsW / metrics.length;
    metrics.forEach((st, idx) => {
      const sx = barX + 18 + idx * colW;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#475569';
      ctx.font = '700 11px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(st.label, sx, barY + 34);

      ctx.fillStyle = '#0F172A';
      const valFont = isPortrait ? (metrics.length >= 4 ? 22 : 29) : 31;
      ctx.font = `800 ${valFont}px Outfit, system-ui, sans-serif`;
      drawTruncatedText(ctx, st.value, sx, barY + 68, colW - 10);

      if (st.unit) {
        ctx.fillStyle = palette.primary === '#FFFFFF' ? '#475569' : palette.routeHex;
        ctx.font = '700 12px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(st.unit.toUpperCase(), sx, barY + 87);
      }
    });
  }

  if (hasElev) {
    const strokeHex = palette.primary === '#FFFFFF' ? '#0F172A' : palette.routeHex;
    if (isPortrait) {
      drawMiniElevationProfile(
        ctx,
        barX + 18,
        barY + 102,
        barW - 36,
        58,
        plan,
        frame.routeProgress,
        strokeHex,
        palette.softFill,
        'rgba(15, 23, 42, 0.16)'
      );
    } else {
      const ex = barX + barW * 0.66;
      const ew = barW * 0.34 - 22;
      drawMiniElevationProfile(
        ctx,
        ex,
        barY + 26,
        ew,
        78,
        plan,
        frame.routeProgress,
        strokeHex,
        palette.softFill,
        'rgba(15, 23, 42, 0.16)'
      );
    }
  }
  ctx.restore();
}

export function renderRecapCompositeFrame(options: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  mapCanvas: HTMLCanvasElement | null;
  hasLiveMap: boolean;
  ride: Ride;
  plan: RecapTimelinePlan;
  frame: RecapFrameState;
  loadedImages: Map<string, HTMLImageElement>;
  projectedPhotoPoint: { x: number; y: number } | null;
  caloriesKcal?: number;
  overlayConfig?: RecapOverlayConfig;
}): void {
  const {
    ctx,
    width: actualW,
    height: actualH,
    mapCanvas,
    hasLiveMap,
    ride,
    plan,
    frame,
    loadedImages,
    projectedPhotoPoint,
    caloriesKcal = 0,
    overlayConfig,
  } = options;

  const config = overlayConfig ?? createDefaultOverlayConfig(ride);
  const palette = getAccentPalette(config.accent);

  const isPortrait = actualH > actualW;
  // Virtual design coordinates: always 720x1280 (portrait) or 1280x720 (landscape)
  // Scaled smoothly to actual output canvas size (e.g., 540p or 720p)
  const w = isPortrait ? 720 : 1280;
  const h = isPortrait ? 1280 : 720;
  const scaleX = actualW / w;
  const scaleY = actualH / h;

  ctx.save();
  ctx.scale(scaleX, scaleY);

  // 1. Draw 3D MapLibre frame (or stylish fallback topo backdrop)
  if (hasLiveMap && mapCanvas && mapCanvas.width > 0 && mapCanvas.height > 0) {
    ctx.drawImage(mapCanvas, 0, 0, w, h);
  } else {
    drawFallbackTopoBackground(ctx, w, h, plan, frame, palette.primary);
  }

  // 2. Measured top & bottom contrast scrims for crisp readability over any map brightness
  const topScrim = ctx.createLinearGradient(0, 0, 0, h * 0.21);
  topScrim.addColorStop(0, 'rgba(9, 14, 23, 0.72)');
  topScrim.addColorStop(1, 'rgba(9, 14, 23, 0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, w, h * 0.21);

  const botScrim = ctx.createLinearGradient(0, h * 0.68, 0, h);
  botScrim.addColorStop(0, 'rgba(9, 14, 23, 0)');
  botScrim.addColorStop(
    1,
    config.hudStyle === 'cinematic-clean' ? 'rgba(9, 14, 23, 0.92)' : 'rgba(9, 14, 23, 0.84)'
  );
  ctx.fillStyle = botScrim;
  ctx.fillRect(0, h * 0.68, w, h * 0.32);

  const dateLabel = new Date(ride.startedAt).toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const displayTitle = config.customTitle.trim() || ride.title;
  const displaySubtitle =
    config.customSubtitle.trim() || `${ride.region}  ·  ${dateLabel}`;

  // 3. INTRO TITLE OVERLAY
  if (frame.phase === 'intro') {
    const fadeIn = Math.min(1, frame.phaseProgress / 0.22);
    const fadeOut =
      frame.phaseProgress > 0.76 ? Math.max(0, 1 - (frame.phaseProgress - 0.76) / 0.24) : 1;
    const alpha = fadeIn * fadeOut;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(9, 14, 23, 0.44)';
    ctx.fillRect(0, 0, w, h);

    const cardW = isPortrait ? w - 72 : Math.min(680, w - 120);
    const cardH = isPortrait ? 310 : 254;
    const cardX = (w - cardW) / 2;
    const cardY = (h - cardH) / 2 - (1 - fadeIn) * 24;

    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 28);
    ctx.fillStyle = 'rgba(9, 14, 23, 0.88)';
    ctx.fill();
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    const logoSize = 68;
    drawMaxBikeEmblem(ctx, w / 2 - logoSize / 2, cardY + 26, logoSize, palette.primary);

    ctx.textAlign = 'center';
    ctx.fillStyle = palette.secondary;
    ctx.font = '700 18px Outfit, system-ui, sans-serif';
    ctx.fillText('MAXBIKE', w / 2, cardY + 118);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = `800 ${isPortrait ? 32 : 34}px Outfit, system-ui, sans-serif`;
    drawTruncatedText(ctx, displayTitle, w / 2, cardY + 168, cardW - 56);

    ctx.fillStyle = '#CBD5E1';
    ctx.font = '500 19px "Plus Jakarta Sans", system-ui, sans-serif';
    drawTruncatedText(ctx, displaySubtitle, w / 2, cardY + 206, cardW - 56);

    ctx.fillStyle = palette.primary;
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.fillText(
      `${formatDistanceKm(ride.distanceMeters)} km  ·  +${ride.elevationGainM} m  ·  ${formatDuration(ride.movingSeconds)}`,
      w / 2,
      cardY + (isPortrait ? 260 : 236)
    );

    ctx.restore();
    ctx.restore();
    return;
  }

  // 4. FLYOVER HUD
  if (frame.phase === 'flyover') {
    const pad = isPortrait ? 28 : 34;

    // Top-left brand + title header
    if (config.showHeader) {
      const logoSz = isPortrait ? 46 : 48;
      drawMaxBikeEmblem(ctx, pad, pad, logoSz, palette.primary);

      ctx.save();
      ctx.textAlign = 'left';
      ctx.fillStyle = '#F8FAFC';
      ctx.font = `800 ${isPortrait ? 22 : 24}px Outfit, system-ui, sans-serif`;
      drawTruncatedText(ctx, displayTitle, pad + logoSz + 14, pad + 21, w - pad * 2 - logoSz - 24);

      ctx.fillStyle = '#CBD5E1';
      ctx.font = '600 15px "Plus Jakarta Sans", system-ui, sans-serif';
      drawTruncatedText(
        ctx,
        `MaxBike  ·  ${displaySubtitle}`,
        pad + logoSz + 14,
        pad + 42,
        w - pad * 2 - logoSz - 24
      );
      ctx.restore();
    }

    // Milestone Callout Badge (Max Speed / Highest Point)
    if (config.showCallouts && frame.activeCallout) {
      const { cue, openFactor } = frame.activeCallout;
      const bw = 248;
      const bh = 68;
      const bx = w - pad - bw;
      const by = isPortrait ? pad + (config.showHeader ? 70 : 0) - (1 - openFactor) * 14 : pad;

      ctx.save();
      ctx.globalAlpha = openFactor;
      drawRoundedRect(ctx, bx, by, bw, bh, 18);
      ctx.fillStyle = 'rgba(9, 14, 23, 0.9)';
      ctx.fill();
      ctx.strokeStyle = cue.kind === 'max-speed' ? palette.primary : palette.secondary;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = cue.kind === 'max-speed' ? palette.primary : palette.secondary;
      ctx.font = '700 12px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(cue.label.toUpperCase(), bx + 16, by + 26);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 24px "JetBrains Mono", monospace';
      ctx.fillText(cue.valueText, bx + 16, by + 54);
      ctx.restore();
    }

    // Relive Photo Pop-up Card (fast layered border instead of slow shadowBlur)
    if (frame.activePhoto) {
      const { cue, openFactor } = frame.activePhoto;
      const img = loadedImages.get(cue.photo.id);
      const cardW = isPortrait ? Math.min(w - 76, 480) : 390;
      const photoH = isPortrait ? Math.round(cardW * 0.72) : 250;
      const footerH = 66;
      const cardH = photoH + footerH + 20;
      const cardX = isPortrait ? (w - cardW) / 2 : w - pad - cardW;
      const cardY = isPortrait ? h * 0.19 : Math.max(pad + 64, (h - cardH) / 2 - 44);

      const scale = 0.74 + 0.26 * openFactor;
      const cx = cardX + cardW / 2;
      const cy = cardY + cardH / 2;

      ctx.save();
      ctx.globalAlpha = Math.min(1, openFactor);

      if (projectedPhotoPoint) {
        const px = projectedPhotoPoint.x / scaleX;
        const py = projectedPhotoPoint.y / scaleY;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(cx, cardY + cardH);
        ctx.stroke();

        ctx.fillStyle = palette.primary;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(px, py, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      ctx.translate(cx, cy);
      ctx.scale(scale, scale);
      ctx.translate(-cx, -cy);

      // Fast crisp elevation halo (replaces heavy shadowBlur for silky 30fps on Android)
      drawRoundedRect(ctx, cardX - 4, cardY + 6, cardW + 8, cardH + 6, 26);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
      ctx.fill();

      drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 22);
      ctx.fillStyle = '#0F172A';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.lineWidth = 4;
      ctx.stroke();

      ctx.save();
      drawRoundedRect(ctx, cardX + 10, cardY + 10, cardW - 20, photoH, 14);
      ctx.clip();
      if (img && img.complete && img.naturalWidth > 0) {
        drawCoverImage(ctx, img, cardX + 10, cardY + 10, cardW - 20, photoH);
      } else {
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(cardX + 10, cardY + 10, cardW - 20, photoH);
      }
      ctx.restore();

      ctx.textAlign = 'left';
      ctx.fillStyle = '#F8FAFC';
      ctx.font = '700 18px "Plus Jakarta Sans", system-ui, sans-serif';
      drawTruncatedText(
        ctx,
        cue.photo.caption || `Recuerdo en km ${cue.kmAtPhoto.toFixed(1)}`,
        cardX + 18,
        cardY + photoH + 38,
        cardW - 36
      );

      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 14px "JetBrains Mono", monospace';
      ctx.fillText(
        `Km ${cue.kmAtPhoto.toFixed(1)}  ·  Altitud ${Math.round(cue.photo.altitudeM)} m`,
        cardX + 18,
        cardY + photoH + 62
      );
      ctx.restore();
    }

    // Resolve user-selected live telemetry metrics (up to 4 cleanly in HUD)
    const activeMetrics = config.metrics
      .slice(0, 4)
      .map((key) => resolveMetricValue(key, frame, palette, caloriesKcal));

    switch (config.hudStyle) {
      case 'cinematic-clean':
        drawHudCinematicClean(ctx, w, h, pad, isPortrait, activeMetrics, config, palette, plan, frame);
        break;
      case 'pro-telemetry':
        drawHudProTelemetry(ctx, w, h, pad, isPortrait, activeMetrics, config, palette, plan, frame, ride);
        break;
      case 'floating-chips':
        drawHudFloatingChips(ctx, w, h, pad, isPortrait, activeMetrics, config, palette, plan, frame);
        break;
      case 'retro-digital':
        drawHudRetroDigital(ctx, w, h, pad, isPortrait, activeMetrics, config, plan, frame);
        break;
      case 'sport-poster':
        drawHudSportPoster(ctx, w, h, pad, isPortrait, activeMetrics, config, palette, plan, frame);
        break;
      case 'relive-classic':
      default:
        drawHudReliveClassic(ctx, w, h, pad, isPortrait, activeMetrics, config, palette, plan, frame, ride);
        break;
    }

    ctx.restore();
    return;
  }

  // 5. OUTRO FULL SUMMARY CARD
  const fadeIn = Math.min(1, Math.max(0, (frame.phaseProgress - 0.14) / 0.25));
  ctx.save();
  ctx.globalAlpha = fadeIn;
  ctx.fillStyle = 'rgba(9, 14, 23, 0.56)';
  ctx.fillRect(0, 0, w, h);

  const hasPhotos = plan.photoCues.length > 0;
  const cardW = isPortrait ? w - 56 : Math.min(820, w - 110);
  const cardH = isPortrait ? (hasPhotos ? 660 : 540) : hasPhotos ? 510 : 410;
  const cardX = (w - cardW) / 2;
  const cardY = (h - cardH) / 2 + (1 - fadeIn) * 20;

  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 30);
  ctx.fillStyle = config.hudStyle === 'sport-poster' ? 'rgba(248, 250, 252, 0.95)' : 'rgba(9, 14, 23, 0.92)';
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 2.2;
  ctx.stroke();

  const isLightOutro = config.hudStyle === 'sport-poster';
  const titleColor = isLightOutro ? '#0F172A' : '#F8FAFC';
  const mutedColor = isLightOutro ? '#475569' : '#94A3B8';

  const logoSz = 62;
  drawMaxBikeEmblem(ctx, w / 2 - logoSz / 2, cardY + 26, logoSz, palette.primary);

  ctx.textAlign = 'center';
  ctx.fillStyle = isLightOutro ? palette.routeHex : palette.secondary;
  ctx.font = '800 16px Outfit, system-ui, sans-serif';
  ctx.fillText('MAXBIKE', w / 2, cardY + 109);

  ctx.fillStyle = titleColor;
  ctx.font = `800 ${isPortrait ? 30 : 32}px Outfit, system-ui, sans-serif`;
  drawTruncatedText(ctx, displayTitle, w / 2, cardY + 150, cardW - 56);

  ctx.fillStyle = mutedColor;
  ctx.font = '600 17px "Plus Jakarta Sans", system-ui, sans-serif';
  drawTruncatedText(ctx, displaySubtitle, w / 2, cardY + 180, cardW - 56);

  ctx.strokeStyle = isLightOutro ? 'rgba(15, 23, 42, 0.14)' : 'rgba(148, 163, 184, 0.2)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cardX + 32, cardY + 204);
  ctx.lineTo(cardX + cardW - 32, cardY + 204);
  ctx.stroke();

  const summaryStats = [
    {
      label: 'Distancia total',
      value: `${formatDistanceKm(ride.distanceMeters)} km`,
      color: isLightOutro ? palette.routeHex : palette.primary,
    },
    {
      label: 'Vel. promedio',
      value: `${ride.avgSpeedKmh.toFixed(1)} km/h`,
      color: isLightOutro ? '#0284C7' : palette.secondary,
    },
    { label: 'Vel. máxima', value: `${ride.maxSpeedKmh.toFixed(1)} km/h`, color: titleColor },
    { label: 'Tiempo pedaleando', value: formatDuration(ride.movingSeconds), color: titleColor },
    {
      label: caloriesKcal > 0 ? 'Calorías est.' : 'Tiempo total',
      value: caloriesKcal > 0 ? `${caloriesKcal} kcal` : formatDuration(ride.elapsedSeconds),
      color: caloriesKcal > 0 ? (isLightOutro ? '#D97706' : '#FBBF24') : mutedColor,
    },
    {
      label: 'Desnivel + / Alt. máx',
      value: `+${ride.elevationGainM} m · ${ride.maxAltitudeM} m`,
      color: isLightOutro ? '#059669' : '#34D399',
    },
  ];

  const cols = isPortrait ? 2 : 3;
  const rows = Math.ceil(summaryStats.length / cols);
  const gridX = cardX + 32;
  const gridY = cardY + 228;
  const gridW = cardW - 64;
  const cellW = gridW / cols;
  const cellH = isPortrait ? 92 : 84;

  summaryStats.forEach((st, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const sx = gridX + col * cellW;
    const sy = gridY + row * cellH;

    ctx.textAlign = 'left';
    ctx.fillStyle = mutedColor;
    ctx.font = '600 14px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(st.label, sx + 8, sy + 20);

    ctx.fillStyle = st.color;
    ctx.font = `800 ${isPortrait && idx === 5 ? 20 : 25}px "JetBrains Mono", monospace`;
    drawTruncatedText(ctx, st.value, sx + 8, sy + 54, cellW - 18);
  });

  if (hasPhotos) {
    const stripY = gridY + rows * cellH + 12;
    const thumbs = plan.photoCues.slice(0, 4);
    const gap = 12;
    const thumbW = (gridW - gap * (thumbs.length - 1)) / thumbs.length;
    const thumbH = isPortrait ? 104 : 88;

    thumbs.forEach((cue, idx) => {
      const tx = gridX + idx * (thumbW + gap);
      const img = loadedImages.get(cue.photo.id);
      ctx.save();
      drawRoundedRect(ctx, tx, stripY, thumbW, thumbH, 14);
      ctx.clip();
      if (img && img.complete && img.naturalWidth > 0) {
        drawCoverImage(ctx, img, tx, stripY, thumbW, thumbH);
      } else {
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(tx, stripY, thumbW, thumbH);
      }
      ctx.restore();

      ctx.strokeStyle = isLightOutro ? 'rgba(15, 23, 42, 0.16)' : 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1.5;
      drawRoundedRect(ctx, tx, stripY, thumbW, thumbH, 14);
      ctx.stroke();
    });
  }

  ctx.restore();
  ctx.restore();
}
