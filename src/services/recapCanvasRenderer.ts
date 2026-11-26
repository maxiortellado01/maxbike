import type { Ride } from '../types/ride';
import { formatDistanceKm, formatDuration } from './geoMath';
import type { RecapFrameState, RecapTimelinePlan } from './recapTimeline';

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

function drawMaxBikeEmblem(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.save();
  // Dark rounded icon box
  drawRoundedRect(ctx, x, y, size, size, size * 0.24);
  ctx.fillStyle = '#090E17';
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = Math.max(1.2, size * 0.03);
  ctx.stroke();

  // Scale internal road bike coordinates from 512x512 icon.svg
  const scale = size / 512;
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Wheels
  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.arc(164, 288, 64, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(348, 288, 64, 0, Math.PI * 2);
  ctx.stroke();

  // Racing road diamond frame + aero fork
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

  // Curved drop handlebars
  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = 16;
  ctx.beginPath();
  ctx.moveTo(310, 182);
  ctx.lineTo(305, 158);
  ctx.lineTo(336, 158);
  ctx.bezierCurveTo(366, 158, 368, 206, 336, 206);
  ctx.lineTo(322, 206);
  ctx.stroke();

  // Orange saddle & crankset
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

function drawFallbackTopoBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  plan: RecapTimelinePlan,
  frame: RecapFrameState
): void {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#0B1220');
  grad.addColorStop(0.5, '#101B2E');
  grad.addColorStop(1, '#090E17');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle topographic grid lines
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

  // Project route nicely in center if WebGL map isn't available offline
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

  // Ghost full route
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

  // Active glowing route
  const maxIdx = Math.max(1, Math.min(pts.length - 1, frame.currentTrackIndex + 1));
  ctx.strokeStyle = '#FB923C';
  ctx.lineWidth = 7;
  ctx.shadowColor = 'rgba(251, 146, 60, 0.7)';
  ctx.shadowBlur = 14;
  ctx.beginPath();
  for (let i = 0; i <= maxIdx; i++) {
    const [px, py] = project(pts[i].lng, pts[i].lat);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  // Current cyclist marker
  const [cx, cy] = project(frame.currentPoint.lng, frame.currentPoint.lat);
  ctx.shadowBlur = 0;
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
  routeProgress: number
): void {
  const pts = plan.points;
  if (pts.length < 2) return;
  const eleSpan = Math.max(10, plan.maxEle - plan.minEle);
  const sampleCount = Math.min(72, pts.length);

  ctx.save();
  // Subtle baseline
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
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

  // Full ghost elevation line
  ctx.beginPath();
  coords.forEach(([px, py], i) => {
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.4)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Active climbed portion clipped to progress width
  const clipW = Math.max(2, w * routeProgress);
  ctx.beginPath();
  ctx.rect(x, y - 4, clipW, h + 8);
  ctx.clip();

  const fillGrad = ctx.createLinearGradient(0, y, 0, y + h);
  fillGrad.addColorStop(0, 'rgba(251, 146, 60, 0.55)');
  fillGrad.addColorStop(1, 'rgba(251, 146, 60, 0.04)');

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
  ctx.strokeStyle = '#FB923C';
  ctx.lineWidth = 2.5;
  ctx.stroke();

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
}): void {
  const {
    ctx,
    width: w,
    height: h,
    mapCanvas,
    hasLiveMap,
    ride,
    plan,
    frame,
    loadedImages,
    projectedPhotoPoint,
    caloriesKcal,
  } = options;

  const isPortrait = h > w;

  // 1. Draw 3D MapLibre frame (or stylish fallback topo backdrop)
  if (hasLiveMap && mapCanvas && mapCanvas.width > 0 && mapCanvas.height > 0) {
    ctx.drawImage(mapCanvas, 0, 0, w, h);
  } else {
    drawFallbackTopoBackground(ctx, w, h, plan, frame);
  }

  // 2. Measured top & bottom contrast scrims for crisp readability over any map brightness
  const topScrim = ctx.createLinearGradient(0, 0, 0, h * 0.22);
  topScrim.addColorStop(0, 'rgba(9, 14, 23, 0.78)');
  topScrim.addColorStop(1, 'rgba(9, 14, 23, 0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, w, h * 0.22);

  const botScrim = ctx.createLinearGradient(0, h * 0.7, 0, h);
  botScrim.addColorStop(0, 'rgba(9, 14, 23, 0)');
  botScrim.addColorStop(1, 'rgba(9, 14, 23, 0.88)');
  ctx.fillStyle = botScrim;
  ctx.fillRect(0, h * 0.7, w, h * 0.3);

  const dateLabel = new Date(ride.startedAt).toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  // 3. INTRO TITLE OVERLAY
  if (frame.phase === 'intro') {
    const fadeIn = Math.min(1, frame.phaseProgress / 0.22);
    const fadeOut = frame.phaseProgress > 0.76 ? Math.max(0, 1 - (frame.phaseProgress - 0.76) / 0.24) : 1;
    const alpha = fadeIn * fadeOut;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(9, 14, 23, 0.42)';
    ctx.fillRect(0, 0, w, h);

    const cardW = isPortrait ? w - 72 : Math.min(680, w - 120);
    const cardH = isPortrait ? 310 : 250;
    const cardX = (w - cardW) / 2;
    const cardY = (h - cardH) / 2 - (1 - fadeIn) * 24;

    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 28);
    ctx.fillStyle = 'rgba(9, 14, 23, 0.84)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Centered MaxBike logo + wordmark
    const logoSize = 68;
    drawMaxBikeEmblem(ctx, w / 2 - logoSize / 2, cardY + 26, logoSize);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#38BDF8';
    ctx.font = '700 18px Outfit, system-ui, sans-serif';
    ctx.fillText('MAXBIKE', w / 2, cardY + 118);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = `800 ${isPortrait ? 32 : 34}px Outfit, system-ui, sans-serif`;
    drawTruncatedText(ctx, ride.title, w / 2, cardY + 168, cardW - 56);

    ctx.fillStyle = '#CBD5E1';
    ctx.font = '500 20px "Plus Jakarta Sans", system-ui, sans-serif';
    drawTruncatedText(ctx, `${ride.region}  ·  ${dateLabel}`, w / 2, cardY + 206, cardW - 56);

    ctx.fillStyle = '#FB923C';
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.fillText(
      `${formatDistanceKm(ride.distanceMeters)} km  ·  +${ride.elevationGainM} m  ·  ${formatDuration(ride.movingSeconds)}`,
      w / 2,
      cardY + (isPortrait ? 260 : 232)
    );

    ctx.restore();
    return;
  }

  // 4. FLYOVER HUD (Top Brand Header + Live Telemetry + Elevation + Callouts + Photo Popup)
  if (frame.phase === 'flyover') {
    const pad = isPortrait ? 28 : 34;

    // Top-left brand + title header
    const logoSz = isPortrait ? 46 : 48;
    drawMaxBikeEmblem(ctx, pad, pad, logoSz);

    ctx.save();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#F8FAFC';
    ctx.font = `800 ${isPortrait ? 22 : 24}px Outfit, system-ui, sans-serif`;
    drawTruncatedText(ctx, ride.title, pad + logoSz + 14, pad + 21, w - pad * 2 - logoSz - 24);

    ctx.fillStyle = '#CBD5E1';
    ctx.font = '600 15px "Plus Jakarta Sans", system-ui, sans-serif';
    drawTruncatedText(ctx, `MaxBike  ·  ${ride.region}  ·  ${dateLabel}`, pad + logoSz + 14, pad + 42, w - pad * 2 - logoSz - 24);
    ctx.restore();

    // Milestone Callout Badge (Max Speed / Highest Point)
    if (frame.activeCallout) {
      const { cue, openFactor } = frame.activeCallout;
      const bw = 248;
      const bh = 68;
      const bx = isPortrait ? w - pad - bw : w - pad - bw;
      const by = isPortrait ? pad + 70 - (1 - openFactor) * 16 : pad;

      ctx.save();
      ctx.globalAlpha = openFactor;
      drawRoundedRect(ctx, bx, by, bw, bh, 18);
      ctx.fillStyle = 'rgba(9, 14, 23, 0.88)';
      ctx.fill();
      ctx.strokeStyle = cue.kind === 'max-speed' ? '#FB923C' : '#38BDF8';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = cue.kind === 'max-speed' ? '#FDBA74' : '#7DD3FC';
      ctx.font = '700 13px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(cue.label.toUpperCase(), bx + 16, by + 26);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 24px "JetBrains Mono", monospace';
      ctx.fillText(cue.valueText, bx + 16, by + 54);
      ctx.restore();
    }

    // Relive Photo Pop-up Card when reaching a geolocated photo
    if (frame.activePhoto) {
      const { cue, openFactor } = frame.activePhoto;
      const img = loadedImages.get(cue.photo.id);
      const cardW = isPortrait ? Math.min(w - 76, 480) : 390;
      const photoH = isPortrait ? Math.round(cardW * 0.72) : 250;
      const footerH = 66;
      const cardH = photoH + footerH + 20;
      const cardX = isPortrait ? (w - cardW) / 2 : w - pad - cardW;
      const cardY = isPortrait ? h * 0.2 : Math.max(pad + 64, (h - cardH) / 2 - 44);

      const scale = 0.72 + 0.28 * openFactor;
      const cx = cardX + cardW / 2;
      const cy = cardY + cardH / 2;

      ctx.save();
      ctx.globalAlpha = Math.min(1, openFactor);

      // Leader line from map photo pin to photo card
      if (projectedPhotoPoint) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(projectedPhotoPoint.x, projectedPhotoPoint.y);
        ctx.lineTo(cx, cardY + cardH);
        ctx.stroke();

        ctx.fillStyle = '#FB923C';
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(projectedPhotoPoint.x, projectedPhotoPoint.y, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      ctx.translate(cx, cy);
      ctx.scale(scale, scale);
      ctx.translate(-cx, -cy);

      // Card shadow + Polaroid frame
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = 32;
      ctx.shadowOffsetY = 14;
      drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 22);
      ctx.fillStyle = '#0F172A';
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.lineWidth = 4;
      ctx.stroke();

      // Photo image area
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

      // Photo caption & km/altitude meta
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

    // Bottom Live Telemetry HUD Panel
    const hudH = isPortrait ? 190 : 134;
    const hudW = w - pad * 2;
    const hudX = pad;
    const hudY = h - pad - hudH;

    ctx.save();
    drawRoundedRect(ctx, hudX, hudY, hudW, hudH, 24);
    ctx.fillStyle = 'rgba(9, 14, 23, 0.84)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const stats = [
      { label: 'DISTANCIA', value: `${formatDistanceKm(frame.liveDistanceM)}`, unit: 'km', accent: '#FB923C' },
      { label: 'VELOCIDAD', value: `${frame.liveSpeedKmh.toFixed(1)}`, unit: 'km/h', accent: '#38BDF8' },
      { label: 'ALTITUD', value: `${frame.liveAltitudeM}`, unit: 'm', accent: '#F8FAFC' },
      { label: 'TIEMPO', value: formatDuration(frame.liveMovingSec), unit: '', accent: '#F8FAFC' },
    ];

    if (isPortrait) {
      const colW = (hudW - 36) / 4;
      stats.forEach((st, idx) => {
        const sx = hudX + 18 + idx * colW;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#94A3B8';
        ctx.font = '700 11px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(st.label, sx, hudY + 30);

        ctx.fillStyle = st.accent;
        ctx.font = `800 ${idx === 3 ? 21 : 25}px "JetBrains Mono", monospace`;
        ctx.fillText(st.value, sx, hudY + 62);

        if (st.unit) {
          ctx.fillStyle = '#CBD5E1';
          ctx.font = '600 12px "Plus Jakarta Sans", system-ui, sans-serif';
          ctx.fillText(st.unit, sx, hudY + 80);
        }
      });

      // Mini elevation profile across bottom of portrait HUD
      drawMiniElevationProfile(ctx, hudX + 18, hudY + 100, hudW - 36, 70, plan, frame.routeProgress);
    } else {
      // Landscape: stats on left 62%, mini elevation profile on right 34%
      const statsAreaW = hudW * 0.62;
      const colW = (statsAreaW - 24) / 4;
      stats.forEach((st, idx) => {
        const sx = hudX + 24 + idx * colW;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#94A3B8';
        ctx.font = '700 12px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(st.label, sx, hudY + 36);

        ctx.fillStyle = st.accent;
        ctx.font = `800 ${idx === 3 ? 24 : 30}px "JetBrains Mono", monospace`;
        ctx.fillText(st.value, sx, hudY + 76);

        if (st.unit) {
          ctx.fillStyle = '#CBD5E1';
          ctx.font = '600 13px "Plus Jakarta Sans", system-ui, sans-serif';
          ctx.fillText(st.unit, sx, hudY + 98);
        }
      });

      const elevX = hudX + statsAreaW + 14;
      const elevW = hudW - statsAreaW - 36;
      ctx.fillStyle = '#94A3B8';
      ctx.font = '700 11px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(`PERFIL DE ALTITUD (+${ride.elevationGainM} m)`, elevX, hudY + 30);
      drawMiniElevationProfile(ctx, elevX, hudY + 42, elevW, 74, plan, frame.routeProgress);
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
  ctx.fillStyle = 'rgba(9, 14, 23, 0.90)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Brand lockup + Ride Title
  const logoSz = 62;
  drawMaxBikeEmblem(ctx, w / 2 - logoSz / 2, cardY + 26, logoSz);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#38BDF8';
  ctx.font = '800 16px Outfit, system-ui, sans-serif';
  ctx.fillText('MAXBIKE', w / 2, cardY + 109);

  ctx.fillStyle = '#F8FAFC';
  ctx.font = `800 ${isPortrait ? 30 : 32}px Outfit, system-ui, sans-serif`;
  drawTruncatedText(ctx, ride.title, w / 2, cardY + 150, cardW - 56);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 17px "Plus Jakarta Sans", system-ui, sans-serif';
  drawTruncatedText(ctx, `${ride.region}  ·  ${dateLabel}`, w / 2, cardY + 180, cardW - 56);

  // Divider
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cardX + 32, cardY + 204);
  ctx.lineTo(cardX + cardW - 32, cardY + 204);
  ctx.stroke();

  // 6 Summary Stats Grid
  const summaryStats = [
    { label: 'Distancia total', value: `${formatDistanceKm(ride.distanceMeters)} km`, color: '#FB923C' },
    { label: 'Vel. promedio', value: `${ride.avgSpeedKmh.toFixed(1)} km/h`, color: '#38BDF8' },
    { label: 'Vel. máxima', value: `${ride.maxSpeedKmh.toFixed(1)} km/h`, color: '#F8FAFC' },
    { label: 'Tiempo pedaleando', value: formatDuration(ride.movingSeconds), color: '#F8FAFC' },
    {
      label: caloriesKcal !== undefined && caloriesKcal > 0 ? 'Calorías est.' : 'Tiempo total',
      value:
        caloriesKcal !== undefined && caloriesKcal > 0
          ? `${caloriesKcal} kcal`
          : formatDuration(ride.elapsedSeconds),
      color: caloriesKcal !== undefined && caloriesKcal > 0 ? '#FBBF24' : '#CBD5E1',
    },
    { label: 'Desnivel + / Alt. máx', value: `+${ride.elevationGainM} m · ${ride.maxAltitudeM} m`, color: '#34D399' },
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
    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 14px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(st.label, sx + 8, sy + 20);

    ctx.fillStyle = st.color;
    ctx.font = `800 ${isPortrait && idx === 5 ? 20 : 25}px "JetBrains Mono", monospace`;
    drawTruncatedText(ctx, st.value, sx + 8, sy + 54, cellW - 18);
  });

  // Photo thumbnail strip at bottom of summary card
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

      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1.5;
      drawRoundedRect(ctx, tx, stripY, thumbW, thumbH, 14);
      ctx.stroke();
    });
  }

  ctx.restore();
}
