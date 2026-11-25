export interface VideoMetadataResult {
  capturedAt: number;
  timeSource: 'mp4-mvhd' | 'file-modified';
  durationSec: number;
  posterDataUrl: string;
}

const MAC_EPOCH_OFFSET_MS = 2082844800 * 1000; // Seconds from 1904-01-01 to 1970-01-01 in ms

function scanBufferForMvhdCreationTime(buf: ArrayBuffer): number | null {
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);
  // Look for 'mvhd' atom marker (0x6D 0x76 0x68 0x64)
  for (let i = 4; i + 28 < bytes.length; i++) {
    if (
      bytes[i] === 0x6d &&
      bytes[i + 1] === 0x76 &&
      bytes[i + 2] === 0x68 &&
      bytes[i + 3] === 0x64
    ) {
      const boxSize = view.getUint32(i - 4, false);
      if (boxSize < 32 || boxSize > 1024) continue;
      const version = bytes[i + 4];
      let qtSeconds = 0;
      if (version === 0) {
        qtSeconds = view.getUint32(i + 8, false);
      } else if (version === 1 && i + 20 < bytes.length) {
        const hi = view.getUint32(i + 8, false);
        const lo = view.getUint32(i + 12, false);
        qtSeconds = hi * 4294967296 + lo;
      } else {
        continue;
      }

      if (qtSeconds > 0) {
        const unixMs = qtSeconds * 1000 - MAC_EPOCH_OFFSET_MS;
        const year2015 = Date.UTC(2015, 0, 1);
        const maxFuture = Date.now() + 2 * 86_400_000;
        if (unixMs >= year2015 && unixMs <= maxFuture) {
          return unixMs;
        }
      }
    }
  }
  return null;
}

export async function extractVideoCreationTime(
  file: File
): Promise<{ capturedAt: number; timeSource: 'mp4-mvhd' | 'file-modified' }> {
  try {
    const headSlice = await file.slice(0, Math.min(file.size, 262144)).arrayBuffer();
    const headTs = scanBufferForMvhdCreationTime(headSlice);
    if (headTs !== null) {
      return { capturedAt: headTs, timeSource: 'mp4-mvhd' };
    }

    if (file.size > 262144) {
      const tailStart = Math.max(0, file.size - 524288);
      const tailSlice = await file.slice(tailStart, file.size).arrayBuffer();
      const tailTs = scanBufferForMvhdCreationTime(tailSlice);
      if (tailTs !== null) {
        return { capturedAt: tailTs, timeSource: 'mp4-mvhd' };
      }
    }
  } catch {
    // Fallback to file.lastModified
  }

  return {
    capturedAt: file.lastModified || Date.now(),
    timeSource: 'file-modified',
  };
}

function createFallbackVideoPoster(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 360;
  const ctx = canvas.getContext('2d');
  if (!ctx) return 'data:image/jpeg;base64,';
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, 480, 360);
  ctx.fillStyle = '#0284C7';
  ctx.beginPath();
  ctx.arc(240, 180, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(226, 158);
  ctx.lineTo(266, 180);
  ctx.lineTo(226, 202);
  ctx.closePath();
  ctx.fill();
  return canvas.toDataURL('image/jpeg', 0.8);
}

export async function extractVideoMetadata(file: File): Promise<VideoMetadataResult> {
  const { capturedAt, timeSource } = await extractVideoCreationTime(file);
  const objectUrl = URL.createObjectURL(file);

  try {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.src = objectUrl;

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('timeout')), 8000);
      video.onloadeddata = () => {
        clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(timeout);
        reject(new Error('video-load-error'));
      };
    });

    const durationSec = Number.isFinite(video.duration) ? Math.max(0, Math.round(video.duration)) : 0;

    if (durationSec > 0.4) {
      await new Promise<void>((resolve) => {
        const timeout = setTimeout(resolve, 1500);
        video.onseeked = () => {
          clearTimeout(timeout);
          resolve();
        };
        video.currentTime = Math.min(0.4, durationSec * 0.25);
      });
    }

    const maxDim = 960;
    let w = video.videoWidth || 640;
    let h = video.videoHeight || 480;
    if (w > maxDim || h > maxDim) {
      if (w >= h) {
        h = Math.round((h * maxDim) / w);
        w = maxDim;
      } else {
        w = Math.round((w * maxDim) / h);
        h = maxDim;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        capturedAt,
        timeSource,
        durationSec,
        posterDataUrl: createFallbackVideoPoster(),
      };
    }

    ctx.drawImage(video, 0, 0, w, h);
    let posterDataUrl = canvas.toDataURL('image/jpeg', 0.78);
    if (posterDataUrl.length > 160000) {
      posterDataUrl = canvas.toDataURL('image/jpeg', 0.55);
    }

    return {
      capturedAt,
      timeSource,
      durationSec,
      posterDataUrl,
    };
  } catch {
    return {
      capturedAt,
      timeSource,
      durationSec: 0,
      posterDataUrl: createFallbackVideoPoster(),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function formatVideoDuration(sec?: number): string {
  if (!sec || sec <= 0) return 'Video';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
