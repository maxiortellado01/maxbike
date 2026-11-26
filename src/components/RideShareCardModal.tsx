import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Image as ImageIcon, Share2, Sparkles, X } from 'lucide-react';
import {
  estimateCyclingCalories,
  formatDistanceKm,
  formatDuration,
  getGradeColorHex,
  getSpeedColorHex,
  haversineMeters,
} from '../services/geoMath';
import { saveBlobToDevice, shareBlobOrSave } from '../services/nativeMediaExport';
import type { Ride, RidePhoto, TrackColorMode } from '../types/ride';

interface RideShareCardModalProps {
  ride: Ride;
  photos: RidePhoto[];
  riderWeightKg: number;
  bikeWeightKg: number;
  onNotify: (msg: string) => void;
  onClose: () => void;
}

type CardAspect = '9:16' | '1:1';
type CardBackdrop = 'carbon' | 'transparent' | string; // string = photo id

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

function drawMaxBikeBadge(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, size * 0.24);
  ctx.fillStyle = '#090E17';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
  ctx.lineWidth = Math.max(1.5, size * 0.03);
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

  ctx.strokeStyle = '#FB923C';
  ctx.lineWidth = 17;
  ctx.beginPath();
  ctx.moveTo(178, 160);
  ctx.lineTo(224, 160);
  ctx.stroke();

  ctx.fillStyle = '#FB923C';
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

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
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
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
}

function drawClippedText(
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
  let s = text;
  while (s.length > 2 && ctx.measureText(`${s}…`).width > maxWidth) {
    s = s.slice(0, -1);
  }
  ctx.fillText(`${s}…`, x, y);
}

export const RideShareCardModal: React.FC<RideShareCardModalProps> = ({
  ride,
  photos,
  riderWeightKg,
  bikeWeightKg,
  onNotify,
  onClose,
}) => {
  const imagePhotos = useMemo(
    () => photos.filter((p) => Boolean(p.dataUrl)),
    [photos]
  );

  const [aspect, setAspect] = useState<CardAspect>('9:16');
  const [backdrop, setBackdrop] = useState<CardBackdrop>(() =>
    imagePhotos.length > 0 ? imagePhotos[0].id : 'carbon'
  );
  const [colorMode, setColorMode] = useState<TrackColorMode>('solid');
  const [imageReadySeq, setImageReadySeq] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImgMapRef = useRef<Map<string, HTMLImageElement>>(new Map());

  const width = 1080;
  const height = aspect === '9:16' ? 1920 : 1080;

  const calories = useMemo(
    () =>
      estimateCyclingCalories(
        ride.distanceMeters,
        ride.movingSeconds,
        ride.elevationGainM,
        riderWeightKg,
        bikeWeightKg
      ),
    [bikeWeightKg, ride.distanceMeters, ride.elevationGainM, ride.movingSeconds, riderWeightKg]
  );

  // Preload ride photos
  useEffect(() => {
    const map = new Map<string, HTMLImageElement>();
    for (const p of imagePhotos) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => setImageReadySeq((s) => s + 1);
      img.src = p.dataUrl;
      map.set(p.id, img);
    }
    loadedImgMapRef.current = map;
  }, [imagePhotos]);

  // Render HD Canvas whenever controls change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, width, height);
    const isPortrait = aspect === '9:16';
    const isTransparent = backdrop === 'transparent';

    // 1. Background
    if (!isTransparent) {
      const selectedPhotoImg = backdrop !== 'carbon' ? loadedImgMapRef.current.get(backdrop) : undefined;
      if (selectedPhotoImg && selectedPhotoImg.complete && selectedPhotoImg.naturalWidth > 0) {
        drawCoverImage(ctx, selectedPhotoImg, width, height);
        // Contrast scrims for photo readability
        const topGrad = ctx.createLinearGradient(0, 0, 0, height * 0.34);
        topGrad.addColorStop(0, 'rgba(9, 14, 23, 0.82)');
        topGrad.addColorStop(1, 'rgba(9, 14, 23, 0)');
        ctx.fillStyle = topGrad;
        ctx.fillRect(0, 0, width, height * 0.34);

        const botGrad = ctx.createLinearGradient(0, height * 0.45, 0, height);
        botGrad.addColorStop(0, 'rgba(9, 14, 23, 0)');
        botGrad.addColorStop(0.55, 'rgba(9, 14, 23, 0.72)');
        botGrad.addColorStop(1, 'rgba(9, 14, 23, 0.94)');
        ctx.fillStyle = botGrad;
        ctx.fillRect(0, height * 0.45, width, height * 0.55);
      } else {
        // Dark Carbon signature gradient + subtle topo grid
        const bg = ctx.createLinearGradient(0, 0, width, height);
        bg.addColorStop(0, '#090E17');
        bg.addColorStop(0.55, '#111C2F');
        bg.addColorStop(1, '#090E17');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, width, height);

        ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
        ctx.lineWidth = 1.5;
        for (let gx = 0; gx < width; gx += 90) {
          ctx.beginPath();
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, height);
          ctx.stroke();
        }
        for (let gy = 0; gy < height; gy += 90) {
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(width, gy);
          ctx.stroke();
        }
      }
    }

    const pad = 74;

    // 2. Top Brand Header
    const badgeSize = 84;
    drawMaxBikeBadge(ctx, pad, pad, badgeSize);

    ctx.save();
    ctx.textAlign = 'left';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#38BDF8';
    ctx.font = '800 28px Outfit, system-ui, sans-serif';
    ctx.fillText('MAXBIKE', pad + badgeSize + 24, pad + 34);

    const dateLabel = new Date(ride.startedAt).toLocaleDateString('es-AR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    ctx.fillStyle = '#E2E8F0';
    ctx.font = '600 24px "Plus Jakarta Sans", system-ui, sans-serif';
    drawClippedText(
      ctx,
      `${ride.region}  ·  ${dateLabel}`,
      pad + badgeSize + 24,
      pad + 70,
      width - pad * 2 - badgeSize - 24
    );

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${isPortrait ? 54 : 44}px Outfit, system-ui, sans-serif`;
    drawClippedText(ctx, ride.title, pad, pad + badgeSize + (isPortrait ? 82 : 68), width - pad * 2);
    ctx.restore();

    // 3. Glowing GPS Route Silhouette
    const pts = ride.trackPoints;
    const routeBoxY = isPortrait ? 390 : 280;
    const routeBoxH = isPortrait ? 760 : 350;
    const routeBoxW = width - pad * 2;

    if (pts.length >= 2) {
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

      const cosLat = Math.max(0.25, Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180));
      const spanLng = Math.max(0.0008, (maxLng - minLng) * cosLat);
      const spanLat = Math.max(0.0008, maxLat - minLat);
      const scale = Math.min((routeBoxW * 0.86) / spanLng, (routeBoxH * 0.86) / spanLat);
      const drawW = spanLng * scale;
      const drawH = spanLat * scale;
      const offX = pad + (routeBoxW - drawW) / 2;
      const offY = routeBoxY + (routeBoxH - drawH) / 2;

      const project = (lat: number, lng: number): [number, number] => [
        offX + (lng - minLng) * cosLat * scale,
        offY + drawH - (lat - minLat) * scale,
      ];

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Soft outer glow
      ctx.strokeStyle = 'rgba(251, 146, 60, 0.34)';
      ctx.lineWidth = 22;
      ctx.beginPath();
      pts.forEach((p, idx) => {
        const [px, py] = project(p.lat, p.lng);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      // Core colored segments
      ctx.lineWidth = 10;
      if (colorMode === 'solid') {
        ctx.strokeStyle = '#FB923C';
        ctx.beginPath();
        pts.forEach((p, idx) => {
          const [px, py] = project(p.lat, p.lng);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      } else {
        for (let i = 1; i < pts.length; i++) {
          const prev = pts[i - 1];
          const curr = pts[i];
          const segDist = haversineMeters(prev.lat, prev.lng, curr.lat, curr.lng);
          const dtSec = Math.max(0.5, (curr.ts - prev.ts) / 1000);
          const spd = curr.spd > 0 ? curr.spd : Math.min(75, (segDist / dtSec) * 3.6);
          const grade = segDist >= 8 ? Math.max(-25, Math.min(25, ((curr.ele - prev.ele) / segDist) * 100)) : 0;
          ctx.strokeStyle = colorMode === 'speed' ? getSpeedColorHex(spd) : getGradeColorHex(grade);
          const [x1, y1] = project(prev.lat, prev.lng);
          const [x2, y2] = project(curr.lat, curr.lng);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
      }

      // Start (emerald) & Finish (orange) beacons
      const [sx, sy] = project(pts[0].lat, pts[0].lng);
      const [ex, ey] = project(pts[pts.length - 1].lat, pts[pts.length - 1].lng);

      ctx.fillStyle = '#22C55E';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(sx, sy, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#EA580C';
      ctx.beginPath();
      ctx.arc(ex, ey, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 4. Bottom Stats Grid Card
    const statsPanelH = isPortrait ? 520 : 340;
    const statsPanelY = height - pad - statsPanelH;
    const statsPanelW = width - pad * 2;

    ctx.save();
    drawRoundedRect(ctx, pad, statsPanelY, statsPanelW, statsPanelH, 40);
    ctx.fillStyle = isTransparent ? 'rgba(9, 14, 23, 0.78)' : 'rgba(9, 14, 23, 0.82)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Hero Distance Banner
    ctx.textAlign = 'left';
    ctx.fillStyle = '#94A3B8';
    ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('DISTANCIA RECORRIDA', pad + 48, statsPanelY + 64);

    ctx.fillStyle = '#FB923C';
    ctx.font = `800 ${isPortrait ? 112 : 84}px "JetBrains Mono", monospace`;
    ctx.fillText(formatDistanceKm(ride.distanceMeters), pad + 48, statsPanelY + (isPortrait ? 174 : 148));
    const distTextW = ctx.measureText(formatDistanceKm(ride.distanceMeters)).width;
    ctx.fillStyle = '#E2E8F0';
    ctx.font = `700 ${isPortrait ? 40 : 32}px Outfit, system-ui, sans-serif`;
    ctx.fillText('km', pad + 64 + distTextW, statsPanelY + (isPortrait ? 170 : 144));

    // Divider
    const divY = statsPanelY + (isPortrait ? 216 : 178);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pad + 48, divY);
    ctx.lineTo(pad + statsPanelW - 48, divY);
    ctx.stroke();

    // 4 Metrics Row (or 2x2 in Portrait)
    const items = [
      { label: 'TIEMPO MOV.', value: formatDuration(ride.movingSeconds), color: '#FFFFFF' },
      { label: 'VEL. PROMEDIO', value: `${ride.avgSpeedKmh.toFixed(1)} km/h`, color: '#38BDF8' },
      { label: 'DESNIVEL +', value: `+${ride.elevationGainM} m`, color: '#34D399' },
      { label: 'CALORÍAS EST.', value: `${calories} kcal`, color: '#FBBF24' },
    ];

    if (isPortrait) {
      const colW = (statsPanelW - 96) / 2;
      items.forEach((item, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const ix = pad + 48 + col * colW;
        const iy = divY + 54 + row * 126;

        ctx.fillStyle = '#94A3B8';
        ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(item.label, ix, iy);

        ctx.fillStyle = item.color;
        ctx.font = '800 44px "JetBrains Mono", monospace';
        ctx.fillText(item.value, ix, iy + 54);
      });
    } else {
      const colW = (statsPanelW - 96) / 4;
      items.forEach((item, idx) => {
        const ix = pad + 48 + idx * colW;
        const iy = divY + 52;

        ctx.fillStyle = '#94A3B8';
        ctx.font = '700 18px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(item.label, ix, iy);

        ctx.fillStyle = item.color;
        ctx.font = '800 32px "JetBrains Mono", monospace';
        ctx.fillText(item.value, ix, iy + 48);
      });
    }

    ctx.restore();
  }, [aspect, backdrop, calories, colorMode, height, imageReadySeq, ride, width]);

  const exportBlob = async (): Promise<Blob | null> => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/png', 1.0);
    });
  };

  const slug =
    ride.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'recorrido';
  const fileName = `maxbike-tarjeta-${slug}.png`;

  const handleDownload = async () => {
    const blob = await exportBlob();
    if (!blob) return;
    try {
      const saved = await saveBlobToDevice(blob, fileName, 'image/png');
      onNotify(
        saved.native
          ? `Tarjeta HD guardada en tu galería (${saved.folder}/${saved.fileName}).`
          : 'Tarjeta HD descargada en formato PNG.'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo guardar la tarjeta PNG.');
    }
  };

  const handleShare = async () => {
    const blob = await exportBlob();
    if (!blob) return;
    try {
      const res = await shareBlobOrSave(blob, fileName, 'image/png', {
        title: `MaxBike · ${ride.title}`,
        text: `${formatDistanceKm(ride.distanceMeters)} km en ${ride.region} (+${ride.elevationGainM} m · ${calories} kcal)`,
      });
      if (res.action === 'saved') {
        onNotify('Tarjeta HD descargada en formato PNG.');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo compartir la tarjeta PNG.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-2 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[94vh] overflow-y-auto rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B111E] text-slate-900 dark:text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B111E]/95 backdrop-blur-md">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-5 h-5 text-orange-500 shrink-0" />
            <div className="min-w-0">
              <h3 className="font-display text-base font-extrabold truncate">
                Tarjeta HD para Estados e Instagram
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {ride.title} · {formatDistanceKm(ride.distanceMeters)} km
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar generador de tarjeta"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Preview Canvas */}
          <div className="lg:col-span-7 flex justify-center">
            <div
              className={`w-full rounded-2xl overflow-hidden border border-slate-300 dark:border-slate-700 shadow-xl ${
                backdrop === 'transparent'
                  ? 'bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] dark:bg-[radial-gradient(#334155_1px,transparent_1px)] [background-size:16px_16px]'
                  : 'bg-[#090E17]'
              } ${aspect === '9:16' ? 'max-w-[320px] aspect-[9/16]' : 'max-w-[420px] aspect-square'}`}
            >
              <canvas
                ref={canvasRef}
                width={width}
                height={height}
                className="w-full h-full object-contain block"
              />
            </div>
          </div>

          {/* Controls */}
          <div className="lg:col-span-5 space-y-5">
            {/* Aspect Ratio */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">Formato</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAspect('9:16')}
                  className={`min-h-[44px] min-w-0 px-2.5 py-2 rounded-xl border text-xs font-semibold text-center leading-tight transition-colors ${
                    aspect === '9:16'
                      ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Vertical 9:16 (Stories)
                </button>
                <button
                  type="button"
                  onClick={() => setAspect('1:1')}
                  className={`min-h-[44px] min-w-0 px-2.5 py-2 rounded-xl border text-xs font-semibold text-center leading-tight transition-colors ${
                    aspect === '1:1'
                      ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Cuadrada 1:1 (Post)
                </button>
              </div>
            </div>

            {/* Track Color */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">Color de la silueta GPS</p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'solid', label: 'Naranja' },
                    { id: 'speed', label: 'Velocidad' },
                    { id: 'grade', label: 'Pendiente' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setColorMode(opt.id)}
                    className={`min-h-[40px] min-w-0 px-2 py-2 rounded-xl border text-xs font-semibold text-center leading-tight transition-colors ${
                      colorMode === opt.id
                        ? 'border-orange-500 bg-orange-50 dark:bg-orange-950/30 text-orange-700 dark:text-orange-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Backdrop Selector */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-sky-500" />
                Fondo de la tarjeta
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setBackdrop('carbon')}
                  className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                    backdrop === 'carbon'
                      ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Oscuro Carbono
                </button>
                <button
                  type="button"
                  onClick={() => setBackdrop('transparent')}
                  className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                    backdrop === 'transparent'
                      ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Sticker PNG (Transparente)
                </button>
              </div>

              {imagePhotos.length > 0 && (
                <div className="pt-1">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-1.5">
                    O usá una foto de tu salida como fondo:
                  </p>
                  <div className="grid grid-cols-4 gap-2">
                    {imagePhotos.slice(0, 8).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setBackdrop(p.id)}
                        className={`relative aspect-square rounded-xl overflow-hidden border-2 transition-colors ${
                          backdrop === p.id
                            ? 'border-orange-500'
                            : 'border-slate-200 dark:border-slate-700 opacity-80 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={p.dataUrl}
                          alt={p.caption || 'Foto'}
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Export Buttons */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
              <button
                type="button"
                onClick={() => void handleShare()}
                className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition-colors"
              >
                <Share2 className="w-4 h-4" />
                Compartir en WhatsApp / Instagram
              </button>
              <button
                type="button"
                onClick={() => void handleDownload()}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-4 h-4" />
                Descargar imagen PNG (HD)
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
