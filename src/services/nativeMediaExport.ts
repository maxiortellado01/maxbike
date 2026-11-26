import { Capacitor, registerPlugin } from '@capacitor/core';

interface MediaExportNativePlugin {
  writeChunk(options: {
    fileName: string;
    dataBase64: string;
    append: boolean;
  }): Promise<{ sizeBytes: number }>;
  saveToGallery(options: {
    fileName: string;
    mimeType: string;
  }): Promise<{ saved: boolean; fileName: string; folder: string; uri?: string }>;
  shareFile(options: {
    fileName: string;
    mimeType: string;
    title: string;
    text: string;
  }): Promise<{ shared: boolean }>;
  shareText(options: {
    title: string;
    text: string;
  }): Promise<{ shared: boolean }>;
}

const MediaExportNative = registerPlugin<MediaExportNativePlugin>('MediaExport');

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function stageBlobInAndroidCache(blob: Blob, fileName: string): Promise<void> {
  const chunkSize = 512 * 1024; // 512 KB chunks for flat WebView memory
  let offset = 0;
  let index = 0;
  if (blob.size === 0) {
    await MediaExportNative.writeChunk({
      fileName,
      dataBase64: '',
      append: false,
    });
    return;
  }
  while (offset < blob.size) {
    const end = Math.min(offset + chunkSize, blob.size);
    const buf = await blob.slice(offset, end).arrayBuffer();
    const dataBase64 = uint8ToBase64(new Uint8Array(buf));
    await MediaExportNative.writeChunk({
      fileName,
      dataBase64,
      append: index > 0,
    });
    offset = end;
    index++;
  }
}

export function triggerWebBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function saveBlobToDevice(
  blob: Blob,
  fileName: string,
  mimeType: string
): Promise<{ native: boolean; folder: string; fileName: string }> {
  if (Capacitor.isNativePlatform()) {
    await stageBlobInAndroidCache(blob, fileName);
    const res = await MediaExportNative.saveToGallery({
      fileName,
      mimeType,
    });
    return {
      native: true,
      folder: res.folder || 'Galería',
      fileName: res.fileName || fileName,
    };
  }

  triggerWebBlobDownload(blob, fileName);
  return {
    native: false,
    folder: 'Descargas',
    fileName,
  };
}

export async function shareBlobOrSave(
  blob: Blob,
  fileName: string,
  mimeType: string,
  meta: { title: string; text: string }
): Promise<{ action: 'shared' | 'saved'; folder?: string }> {
  if (Capacitor.isNativePlatform()) {
    await stageBlobInAndroidCache(blob, fileName);
    await MediaExportNative.shareFile({
      fileName,
      mimeType,
      title: meta.title,
      text: meta.text,
    });
    return { action: 'shared' };
  }

  const cleanMime = mimeType.split(';')[0].trim() || blob.type || 'application/octet-stream';
  const file = new File([blob], fileName, { type: cleanMime });
  const nav = navigator as Navigator & {
    canShare?: (data: ShareData) => boolean;
  };
  if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [file] }))) {
    try {
      await nav.share({
        title: meta.title,
        text: meta.text,
        files: [file],
      });
      return { action: 'shared' };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return { action: 'shared' };
      }
    }
  }

  triggerWebBlobDownload(blob, fileName);
  return { action: 'saved', folder: 'Descargas' };
}

export function canShareContent(): boolean {
  return (
    Capacitor.isNativePlatform() ||
    (typeof navigator !== 'undefined' && typeof navigator.share === 'function')
  );
}

export async function shareTextNative(title: string, text: string): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    await MediaExportNative.shareText({ title, text });
    return true;
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    await navigator.share({ title, text });
    return true;
  }

  return false;
}
