import React, { useMemo, useState } from 'react';
import { Camera } from 'lucide-react';
import { haversineMeters } from '../services/geoMath';
import type { RidePhoto, TrackPoint } from '../types/ride';

interface AltitudeChartProps {
  trackPoints: TrackPoint[];
  photos?: RidePhoto[];
  onHoverPoint?: (pt: TrackPoint | null) => void;
  onSelectPhoto?: (photo: RidePhoto) => void;
}

interface Sample {
  distKm: number;
  ele: number;
  spd: number;
  gradePct: number;
  point: TrackPoint;
}

export const AltitudeChart: React.FC<AltitudeChartProps> = ({
  trackPoints,
  photos = [],
  onHoverPoint,
  onSelectPhoto,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const { samples, minEle, maxEle, totalKm, photoMarkers } = useMemo(() => {
    if (trackPoints.length === 0) {
      return { samples: [] as Sample[], minEle: 0, maxEle: 100, totalKm: 0, photoMarkers: [] as { xPct: number; yPct: number; photo: RidePhoto }[] };
    }

    const built: Sample[] = [];
    let cumM = 0;
    let minE = trackPoints[0].ele;
    let maxE = trackPoints[0].ele;

    for (let i = 0; i < trackPoints.length; i++) {
      const curr = trackPoints[i];
      let grade = 0;
      if (i > 0) {
        const prev = trackPoints[i - 1];
        const segM = haversineMeters(prev.lat, prev.lng, curr.lat, curr.lng);
        cumM += segM;
        if (segM >= 10) {
          grade = Math.max(-30, Math.min(30, ((curr.ele - prev.ele) / segM) * 100));
        }
      }
      if (curr.ele < minE) minE = curr.ele;
      if (curr.ele > maxE) maxE = curr.ele;
      built.push({
        distKm: cumM / 1000,
        ele: curr.ele,
        spd: curr.spd,
        gradePct: Number(grade.toFixed(1)),
        point: curr,
      });
    }

    // Pad vertical range slightly for crisp visual framing
    const span = Math.max(12, maxE - minE);
    const padMin = minE - span * 0.12;
    const padMax = maxE + span * 0.15;
    const maxDist = Math.max(0.01, built[built.length - 1].distKm);

    const markers = photos.map((photo) => {
      // Find nearest trackPoint by timestamp or coordinates
      let bestSample = built[0];
      let bestScore = Infinity;
      for (const s of built) {
        const d = haversineMeters(s.point.lat, s.point.lng, photo.lat, photo.lng);
        if (d < bestScore) {
          bestScore = d;
          bestSample = s;
        }
      }
      const xPct = (bestSample.distKm / maxDist) * 100;
      const yPct = 100 - ((bestSample.ele - padMin) / (padMax - padMin)) * 100;
      return { xPct, yPct, photo };
    });

    return {
      samples: built,
      minEle: padMin,
      maxEle: padMax,
      totalKm: maxDist,
      photoMarkers: markers,
    };
  }, [photos, trackPoints]);

  if (samples.length < 2) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 text-center">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          El perfil de altitud aparecerá automáticamente al registrar al menos 2 puntos GPS de movimiento.
        </p>
      </div>
    );
  }

  const width = 680;
  const height = 210;
  const padL = 44;
  const padR = 14;
  const padT = 16;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const getX = (distKm: number) => padL + (distKm / totalKm) * plotW;
  const getY = (ele: number) => padT + (1 - (ele - minEle) / (maxEle - minEle)) * plotH;

  const linePoints = samples.map((s) => `${getX(s.distKm).toFixed(1)},${getY(s.ele).toFixed(1)}`).join(' ');
  const areaPoints = `${padL},${padT + plotH} ${linePoints} ${getX(totalKm).toFixed(1)},${padT + plotH}`;

  const activeSample = hoverIdx !== null ? samples[hoverIdx] : null;

  const handlePointerMove = (clientX: number, rect: DOMRect) => {
    const relX = Math.max(0, Math.min(1, (clientX - rect.left - (padL / width) * rect.width) / ((plotW / width) * rect.width)));
    const targetDist = relX * totalKm;
    let closest = 0;
    let minDiff = Infinity;
    for (let i = 0; i < samples.length; i++) {
      const diff = Math.abs(samples[i].distKm - targetDist);
      if (diff < minDiff) {
        minDiff = diff;
        closest = i;
      }
    }
    setHoverIdx(closest);
    onHoverPoint?.(samples[closest].point);
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">Perfil de altitud y pendiente</h3>
        {activeSample ? (
          <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-200">
            <span>{activeSample.distKm.toFixed(2)} km</span>
            <span aria-hidden="true">·</span>
            <span className="font-semibold text-sky-600 dark:text-sky-400">{Math.round(activeSample.ele)} m</span>
            <span aria-hidden="true">·</span>
            <span>{activeSample.gradePct > 0 ? `+${activeSample.gradePct}` : activeSample.gradePct}%</span>
            <span aria-hidden="true">·</span>
            <span>{activeSample.spd.toFixed(1)} km/h</span>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            <span>Mín {Math.round(minEle)} m</span>
            <span aria-hidden="true">·</span>
            <span>Máx {Math.round(maxEle)} m</span>
          </div>
        )}
      </div>

      <div className="relative w-full select-none">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-48 sm:h-56 overflow-visible touch-none"
          onMouseMove={(e) => handlePointerMove(e.clientX, e.currentTarget.getBoundingClientRect())}
          onTouchMove={(e) => {
            if (e.touches[0]) {
              handlePointerMove(e.touches[0].clientX, e.currentTarget.getBoundingClientRect());
            }
          }}
          onMouseLeave={() => {
            setHoverIdx(null);
            onHoverPoint?.(null);
          }}
        >
          <defs>
            <linearGradient id="eleFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0284C7" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#0284C7" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Horizontal Grid Lines */}
          {[0, 0.5, 1].map((frac) => {
            const y = padT + frac * plotH;
            const eleVal = Math.round(maxEle - frac * (maxEle - minEle));
            return (
              <g key={frac}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="currentColor"
                  className="text-slate-200 dark:text-slate-800"
                  strokeDasharray="3 3"
                />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 dark:fill-slate-500 text-[11px] font-mono tabular-nums"
                >
                  {eleVal}m
                </text>
              </g>
            );
          })}

          {/* Area & Line */}
          <polygon points={areaPoints} fill="url(#eleFill)" />
          <polyline
            fill="none"
            stroke="#0284C7"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={linePoints}
          />

          {/* Photo & Video Markers on Curve */}
          {photoMarkers.map((m, idx) => {
            const cx = padL + (m.xPct / 100) * plotW;
            const cy = padT + (m.yPct / 100) * plotH;
            const isVideo = m.photo.mediaType === 'video';
            return (
              <g
                key={m.photo.id || idx}
                className="cursor-pointer"
                onClick={() => onSelectPhoto?.(m.photo)}
              >
                <circle
                  cx={cx}
                  cy={cy}
                  r="7"
                  className={`${isVideo ? 'fill-sky-500' : 'fill-orange-500'} stroke-white dark:stroke-slate-900`}
                  strokeWidth="2"
                />
              </g>
            );
          })}

          {/* Active Hover Crosshair */}
          {activeSample && (
            <g>
              <line
                x1={getX(activeSample.distKm)}
                y1={padT}
                x2={getX(activeSample.distKm)}
                y2={padT + plotH}
                stroke="#EA580C"
                strokeWidth="1.5"
                strokeDasharray="3 3"
              />
              <circle
                cx={getX(activeSample.distKm)}
                cy={getY(activeSample.ele)}
                r="5"
                className="fill-orange-600 stroke-white dark:stroke-slate-900"
                strokeWidth="2"
              />
            </g>
          )}

          {/* X-axis distance labels */}
          {[0, 0.5, 1].map((frac) => (
            <text
              key={frac}
              x={padL + frac * plotW}
              y={height - 6}
              textAnchor={frac === 0 ? 'start' : frac === 1 ? 'end' : 'middle'}
              className="fill-slate-400 dark:fill-slate-500 text-[11px] font-mono tabular-nums"
            >
              {(totalKm * frac).toFixed(1)} km
            </text>
          ))}
        </svg>

        {photos.length > 0 && (
          <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Camera className="w-3.5 h-3.5 text-orange-500" />
            <span>Tocá los puntos en la curva para ver fotos o videos geolocalizados</span>
          </div>
        )}
      </div>
    </div>
  );
};
