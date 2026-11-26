import React, { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  AlertTriangle,
  Check,
  Copy,
  MapPin,
  MessageCircle,
  Settings,
  Share2,
  X,
} from 'lucide-react';
import type { LiveGpsState } from '../hooks/useRideTracker';
import { canShareContent, shareTextNative } from '../services/nativeMediaExport';
import type { RiderPreferences } from '../types/ride';

interface SosModalProps {
  gps: LiveGpsState;
  riderPrefs: RiderPreferences;
  onOpenSettings: () => void;
  onClose: () => void;
}

function sanitizePhoneForWhatsApp(raw: string): string {
  return raw.replace(/[^\d]/g, '');
}

export const SosModal: React.FC<SosModalProps> = ({
  gps,
  riderPrefs,
  onOpenSettings,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);

  const hasCoords = gps.lat !== null && gps.lng !== null;
  const latStr = hasCoords ? gps.lat!.toFixed(6) : '';
  const lngStr = hasCoords ? gps.lng!.toFixed(6) : '';
  const mapsUrl = hasCoords ? `https://maps.google.com/?q=${latStr},${lngStr}` : '';
  const altPart = gps.altitudeM !== null ? ` (Altitud: ${gps.altitudeM} m)` : '';

  const baseMessage =
    riderPrefs.sosMessage.trim() ||
    '¡Hola! Necesito ayuda con la bici. Te comparto mi ubicación GPS actual:';

  const fullText = hasCoords
    ? `${baseMessage}\n${mapsUrl}\nCoordenadas: ${latStr}, ${lngStr}${altPart}`
    : `${baseMessage}\n(Sin señal GPS exacta todavía, aguardando ubicación)`;

  const waDigits = sanitizePhoneForWhatsApp(riderPrefs.sosPhone);
  const waHref = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(fullText)}`
    : `https://wa.me/?text=${encodeURIComponent(fullText)}`;
  const smsHref = waDigits
    ? `sms:${waDigits}?body=${encodeURIComponent(fullText)}`
    : `sms:?body=${encodeURIComponent(fullText)}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(fullText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Ignore clipboard failure on restricted contexts
    }
  };

  const handleNativeShare = async () => {
    try {
      await shareTextNative('MaxBike · Auxilio GPS', fullText);
    } catch {
      // User cancelled share sheet or native chooser unavailable
    }
  };

  const canNativeShare = canShareContent();
  const isNative = Capacitor.isNativePlatform();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-rose-500/40 bg-white dark:bg-[#0D1320] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 bg-rose-600 text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <div className="min-w-0">
              <h3 className="font-display text-base font-extrabold leading-tight">
                Auxilio / Ubicación SOS
              </h3>
              <p className="text-[11px] text-rose-100 truncate">
                {riderPrefs.sosContactName
                  ? `Contacto: ${riderPrefs.sosContactName}${riderPrefs.sosPhone ? ` · ${riderPrefs.sosPhone}` : ''}`
                  : 'Compartí tu ubicación exacta al instante'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar SOS"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-rose-700/60 hover:bg-rose-700 flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Live Coordinates Card */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 p-3.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-rose-500" />
                Posición GPS actual
              </span>
              {gps.accuracyM !== null && (
                <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                  ±{gps.accuracyM} m
                </span>
              )}
            </div>
            {hasCoords ? (
              <div className="space-y-1">
                <p className="font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-white">
                  {latStr}, {lngStr}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {mapsUrl}
                  {altPart}
                </p>
              </div>
            ) : (
              <p className="text-xs text-amber-700 dark:text-amber-300">
                Todavía no hay señal GPS fija. Acercate a cielo abierto o copiá el mensaje igual.
              </p>
            )}
          </div>

          {/* Preview Message */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300 whitespace-pre-line break-words">
            {fullText}
          </div>

          {/* Primary Actions */}
          <div className="space-y-2.5">
            <a
              href={waHref}
              target={isNative ? undefined : '_blank'}
              rel={isNative ? undefined : 'noopener noreferrer'}
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition-colors"
            >
              <MessageCircle className="w-5 h-5" />
              {waDigits
                ? `Enviar por WhatsApp a ${riderPrefs.sosContactName || riderPrefs.sosPhone}`
                : 'Enviar ubicación por WhatsApp'}
            </a>

            <div className="grid grid-cols-2 gap-2.5">
              {canNativeShare ? (
                <button
                  type="button"
                  onClick={() => void handleNativeShare()}
                  className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5"
                >
                  <Share2 className="w-4 h-4 text-sky-500" />
                  Compartir / SMS
                </button>
              ) : (
                <a
                  href={smsHref}
                  className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5"
                >
                  <Share2 className="w-4 h-4 text-sky-500" />
                  Enviar SMS
                </a>
              )}

              <button
                type="button"
                onClick={() => void handleCopy()}
                className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4 text-slate-500" />}
                {copied ? 'Copiado' : 'Copiar link'}
              </button>
            </div>
          </div>

          {!waDigits && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800/80 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5"
            >
              <Settings className="w-3.5 h-3.5" />
              Configurar contacto de emergencia en Ajustes
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
