import React, { useState } from 'react';
import {
  Download,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  cancelAppUpdateDownload,
  downloadAndInstallAppUpdate,
  installAlreadyDownloadedUpdate,
  openAndroidInstallPermissionSettings,
  type AppUpdateCheckResult,
  type AppUpdateDownloadProgress,
} from '../services/appUpdater';
import { formatBytes } from '../services/geoMath';

interface AppUpdateBannerProps {
  updateInfo: AppUpdateCheckResult;
  onDismiss: () => void;
  onNotify: (msg: string) => void;
}

export const AppUpdateBanner: React.FC<AppUpdateBannerProps> = ({
  updateInfo,
  onDismiss,
  onNotify,
}) => {
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<AppUpdateDownloadProgress | null>(null);
  const [needsPermission, setNeedsPermission] = useState(false);
  const [apkDownloaded, setApkDownloaded] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleStartUpdate = async () => {
    if (!updateInfo.apkUrl || downloading) return;
    setErrorMsg(null);
    setDownloading(true);
    setNeedsPermission(false);
    setProgress({ status: 'downloading', bytesDownloaded: 0, totalBytes: -1, percent: 0 });

    try {
      const res = await downloadAndInstallAppUpdate(updateInfo.apkUrl, (p) => {
        setProgress(p);
      });
      if (res.cancelled) {
        setProgress(null);
        return;
      }
      if (res.downloaded) {
        setApkDownloaded(true);
      }
      if (res.needsInstallPermission) {
        setNeedsPermission(true);
      } else if (res.launchedInstaller) {
        onNotify('Abriendo instalador de Android. Tocá "Actualizar" para completar.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo descargar la actualización.');
    } finally {
      setDownloading(false);
    }
  };

  const handleOpenPermission = async () => {
    setErrorMsg(null);
    try {
      await openAndroidInstallPermissionSettings();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo abrir la configuración.');
    }
  };

  const handleInstallDownloaded = async () => {
    setErrorMsg(null);
    try {
      const res = await installAlreadyDownloadedUpdate();
      if (res.needsInstallPermission) {
        setNeedsPermission(true);
        setErrorMsg('Todavía falta activar "Permitir desde esta fuente" para MaxBike.');
      } else if (res.launchedInstaller) {
        setNeedsPermission(false);
        onNotify('Abriendo instalador de Android. Tocá "Actualizar".');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo abrir el instalador.');
    }
  };

  const handleCancel = async () => {
    await cancelAppUpdateDownload();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-4"
      onClick={() => {
        if (!downloading) onDismiss();
      }}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-sky-500/40 bg-white dark:bg-[#0D1320] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 bg-gradient-to-r from-sky-600 to-indigo-600 text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <Sparkles className="w-5 h-5 shrink-0" />
            <div className="min-w-0">
              <h3 className="font-display text-base font-extrabold leading-tight">
                Nueva actualización de MaxBike
              </h3>
              <p className="text-[11px] text-sky-100 font-mono tabular-nums">
                v{updateInfo.currentVersionName} → v{updateInfo.latestVersionName || 'Nueva'}
              </p>
            </div>
          </div>
          {!downloading && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Cerrar aviso de actualización"
              className="min-h-[38px] min-w-[38px] rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="p-5 space-y-4">
          {updateInfo.notes && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 p-3 text-xs text-slate-700 dark:text-slate-200">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                Última mejora
              </p>
              <p className="break-words">{updateInfo.notes}</p>
            </div>
          )}

          <p className="text-xs text-slate-600 dark:text-slate-300">
            Se descarga y actualiza directo sobre tu app sin borrar tu mapa de Argentina, tus recorridos ni tu cuenta.
          </p>

          {downloading && progress && (
            <div className="rounded-xl border border-sky-500/40 bg-sky-50 dark:bg-sky-950/30 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-sky-900 dark:text-sky-200">
                  Descargando actualización...
                </span>
                <span className="font-mono tabular-nums font-bold text-sky-700 dark:text-sky-300">
                  {progress.percent}%
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-sky-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-sky-600 transition-all duration-150"
                  style={{ width: `${Math.min(100, Math.max(4, progress.percent))}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-sky-800 dark:text-sky-300">
                <span>
                  {formatBytes(progress.bytesDownloaded)}
                  {progress.totalBytes > 0 ? ` / ${formatBytes(progress.totalBytes)}` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCancel()}
                  className="font-sans font-semibold text-rose-600 dark:text-rose-400 underline"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {needsPermission && (
            <div className="rounded-xl border border-amber-400/60 bg-amber-50 dark:bg-amber-950/35 p-3.5 space-y-2.5">
              <div className="flex items-start gap-2 text-xs text-amber-950 dark:text-amber-100">
                <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <p>
                  <strong>Permiso único de Android:</strong> activá <em>"Permitir desde esta fuente"</em> para MaxBike, volvé atrás y tocá <strong>Instalar ahora</strong>.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void handleOpenPermission()}
                  className="min-h-[42px] px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold text-center leading-tight"
                >
                  Abrir permiso de Android
                </button>
                <button
                  type="button"
                  onClick={() => void handleInstallDownloaded()}
                  className="min-h-[42px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold text-center leading-tight"
                >
                  Ya lo activé · Instalar
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-200">
              {errorMsg}
            </div>
          )}

          {!downloading && !needsPermission && (
            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={onDismiss}
                className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Más tarde
              </button>
              {apkDownloaded ? (
                <button
                  type="button"
                  onClick={() => void handleInstallDownloaded()}
                  className="flex-1 min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <RefreshCw className="w-4 h-4 shrink-0" />
                  Instalar ahora
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleStartUpdate()}
                  className="flex-1 min-h-[44px] px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  Actualizar ahora
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
