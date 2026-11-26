import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export const MAXBIKE_UPDATE_MANIFEST_URL =
  'https://github.com/maxiortellado01/maxbike/releases/download/apk-latest/version.json';

export interface InstalledAppInfo {
  versionCode: number;
  versionName: string;
  packageName: string;
  canRequestPackageInstalls: boolean;
}

export interface AppUpdateCheckResult {
  currentVersionCode: number;
  currentVersionName: string;
  latestVersionCode?: number;
  latestVersionName?: string;
  notes?: string;
  publishedAt?: string;
  apkUrl?: string;
  commitSha?: string;
  releaseReady: boolean;
  updateAvailable: boolean;
  canRequestPackageInstalls: boolean;
}

export interface AppUpdateDownloadProgress {
  status: 'downloading' | 'completed' | 'cancelled' | 'error';
  bytesDownloaded: number;
  totalBytes: number;
  percent: number;
}

export interface AppUpdateInstallResult {
  cancelled?: boolean;
  downloaded?: boolean;
  launchedInstaller: boolean;
  needsInstallPermission: boolean;
}

interface AppUpdaterNativePlugin {
  getAppInfo(): Promise<InstalledAppInfo>;
  checkUpdate(options?: { manifestUrl?: string }): Promise<AppUpdateCheckResult>;
  downloadAndInstall(options: { apkUrl: string }): Promise<AppUpdateInstallResult>;
  installDownloadedApk(): Promise<AppUpdateInstallResult>;
  openInstallPermissionSettings(): Promise<{ opened: boolean }>;
  cancelDownload(): Promise<{ cancelled: boolean }>;
  addListener(
    eventName: 'updateDownloadProgress',
    listenerFunc: (data: AppUpdateDownloadProgress) => void
  ): Promise<PluginListenerHandle>;
}

const AppUpdaterNative = registerPlugin<AppUpdaterNativePlugin>('AppUpdater');

export function isNativeAppUpdaterSupported(): boolean {
  return Capacitor.isNativePlatform();
}

export async function getInstalledAppInfo(): Promise<InstalledAppInfo | null> {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    return await AppUpdaterNative.getAppInfo();
  } catch {
    return null;
  }
}

export async function checkForAppUpdate(
  manifestUrl = MAXBIKE_UPDATE_MANIFEST_URL
): Promise<AppUpdateCheckResult> {
  if (!Capacitor.isNativePlatform()) {
    return {
      currentVersionCode: 1,
      currentVersionName: 'Web',
      releaseReady: false,
      updateAvailable: false,
      canRequestPackageInstalls: false,
    };
  }
  return AppUpdaterNative.checkUpdate({ manifestUrl });
}

export async function downloadAndInstallAppUpdate(
  apkUrl: string,
  onProgress?: (progress: AppUpdateDownloadProgress) => void
): Promise<AppUpdateInstallResult> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('La actualización automática solo funciona en la app Android instalada.');
  }

  let listener: PluginListenerHandle | null = null;
  if (onProgress) {
    listener = await AppUpdaterNative.addListener('updateDownloadProgress', onProgress);
  }

  try {
    return await AppUpdaterNative.downloadAndInstall({ apkUrl });
  } finally {
    if (listener) {
      await listener.remove();
    }
  }
}

export async function installAlreadyDownloadedUpdate(): Promise<AppUpdateInstallResult> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('Solo disponible en Android.');
  }
  return AppUpdaterNative.installDownloadedApk();
}

export async function openAndroidInstallPermissionSettings(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  await AppUpdaterNative.openInstallPermissionSettings();
}

export async function cancelAppUpdateDownload(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  await AppUpdaterNative.cancelDownload();
}
