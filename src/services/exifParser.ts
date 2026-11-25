export interface PhotoExifMeta {
  capturedAt: number;
  timeSource: 'exif' | 'file-modified';
  gpsLat: number | null;
  gpsLng: number | null;
  altitudeM: number | null;
}

function readAscii(view: DataView, offset: number, length: number): string {
  let out = '';
  const end = Math.min(view.byteLength, offset + length);
  for (let i = offset; i < end; i++) {
    const code = view.getUint8(i);
    if (code === 0) break;
    out += String.fromCharCode(code);
  }
  return out;
}

function readRational(view: DataView, offset: number, littleEndian: boolean): number | null {
  if (offset + 8 > view.byteLength) return null;
  const num = view.getUint32(offset, littleEndian);
  const den = view.getUint32(offset + 4, littleEndian);
  if (den === 0) return null;
  return num / den;
}

function readDms(view: DataView, offset: number, littleEndian: boolean): number | null {
  const d = readRational(view, offset, littleEndian);
  const m = readRational(view, offset + 8, littleEndian);
  const s = readRational(view, offset + 16, littleEndian);
  if (d === null || m === null || s === null) return null;
  return d + m / 60 + s / 3600;
}

function parseExifDateString(raw: string, offsetStr?: string | null): number | null {
  const match = raw.trim().match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/);
  if (!match) return null;
  const [, y, mo, d, h, mi, s] = match;
  if (offsetStr && /^[+-]\d{2}:\d{2}$/.test(offsetStr.trim())) {
    const iso = `${y}-${mo}-${d}T${h}:${mi}:${s}${offsetStr.trim()}`;
    const parsed = Date.parse(iso);
    if (Number.isFinite(parsed)) return parsed;
  }
  const localTs = new Date(
    Number(y),
    Number(mo) - 1,
    Number(d),
    Number(h),
    Number(mi),
    Number(s)
  ).getTime();
  return Number.isFinite(localTs) ? localTs : null;
}

function getTagValueOffset(
  view: DataView,
  entryOffset: number,
  tiffStart: number,
  littleEndian: boolean
): { type: number; count: number; valueOffset: number } {
  const type = view.getUint16(entryOffset + 2, littleEndian);
  const count = view.getUint32(entryOffset + 4, littleEndian);
  const typeSizes: Record<number, number> = {
    1: 1,
    2: 1,
    3: 2,
    4: 4,
    5: 8,
    7: 1,
    9: 4,
    10: 8,
  };
  const byteSize = (typeSizes[type] || 1) * count;
  const valueOffset =
    byteSize <= 4
      ? entryOffset + 8
      : tiffStart + view.getUint32(entryOffset + 8, littleEndian);
  return { type, count, valueOffset };
}

export async function extractPhotoExif(file: File): Promise<PhotoExifMeta> {
  const fallback: PhotoExifMeta = {
    capturedAt: file.lastModified || Date.now(),
    timeSource: 'file-modified',
    gpsLat: null,
    gpsLng: null,
    altitudeM: null,
  };

  try {
    const buffer = await file.slice(0, 262144).arrayBuffer();
    const view = new DataView(buffer);
    if (view.byteLength < 12 || view.getUint16(0, false) !== 0xffd8) {
      return fallback;
    }

    let pos = 2;
    let tiffStart = -1;
    while (pos + 4 < view.byteLength) {
      if (view.getUint8(pos) !== 0xff) break;
      const marker = view.getUint8(pos + 1);
      if (marker === 0xda || marker === 0xd9) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        pos += 2;
        continue;
      }
      const segLen = view.getUint16(pos + 2, false);
      if (segLen < 2) break;
      if (marker === 0xe1 && pos + 10 < view.byteLength) {
        if (readAscii(view, pos + 4, 6) === 'Exif') {
          tiffStart = pos + 10;
          break;
        }
      }
      pos += 2 + segLen;
    }

    if (tiffStart < 0 || tiffStart + 8 >= view.byteLength) {
      return fallback;
    }

    const byteOrder = view.getUint16(tiffStart, false);
    const littleEndian = byteOrder === 0x4949;
    if (!littleEndian && byteOrder !== 0x4d4d) {
      return fallback;
    }

    const ifd0Offset = tiffStart + view.getUint32(tiffStart + 4, littleEndian);
    if (ifd0Offset + 2 >= view.byteLength) return fallback;

    let dateTimeStr: string | null = null;
    let dateTimeOriginalStr: string | null = null;
    let dateTimeDigitizedStr: string | null = null;
    let offsetTimeOriginalStr: string | null = null;
    let exifIfdOffset: number | null = null;
    let gpsIfdOffset: number | null = null;

    const ifd0Count = view.getUint16(ifd0Offset, littleEndian);
    for (let i = 0; i < ifd0Count; i++) {
      const entry = ifd0Offset + 2 + i * 12;
      if (entry + 12 > view.byteLength) break;
      const tag = view.getUint16(entry, littleEndian);
      if (tag === 0x0132) {
        const { count, valueOffset } = getTagValueOffset(view, entry, tiffStart, littleEndian);
        dateTimeStr = readAscii(view, valueOffset, count);
      } else if (tag === 0x8769) {
        exifIfdOffset = tiffStart + view.getUint32(entry + 8, littleEndian);
      } else if (tag === 0x8825) {
        gpsIfdOffset = tiffStart + view.getUint32(entry + 8, littleEndian);
      }
    }

    if (exifIfdOffset && exifIfdOffset + 2 < view.byteLength) {
      const count = view.getUint16(exifIfdOffset, littleEndian);
      for (let i = 0; i < count; i++) {
        const entry = exifIfdOffset + 2 + i * 12;
        if (entry + 12 > view.byteLength) break;
        const tag = view.getUint16(entry, littleEndian);
        if (tag === 0x9003) {
          const v = getTagValueOffset(view, entry, tiffStart, littleEndian);
          dateTimeOriginalStr = readAscii(view, v.valueOffset, v.count);
        } else if (tag === 0x9004) {
          const v = getTagValueOffset(view, entry, tiffStart, littleEndian);
          dateTimeDigitizedStr = readAscii(view, v.valueOffset, v.count);
        } else if (tag === 0x9011) {
          const v = getTagValueOffset(view, entry, tiffStart, littleEndian);
          offsetTimeOriginalStr = readAscii(view, v.valueOffset, v.count);
        }
      }
    }

    let latRef = 'N';
    let lngRef = 'E';
    let latVal: number | null = null;
    let lngVal: number | null = null;
    let altRef = 0;
    let altVal: number | null = null;

    if (gpsIfdOffset && gpsIfdOffset + 2 < view.byteLength) {
      const count = view.getUint16(gpsIfdOffset, littleEndian);
      for (let i = 0; i < count; i++) {
        const entry = gpsIfdOffset + 2 + i * 12;
        if (entry + 12 > view.byteLength) break;
        const tag = view.getUint16(entry, littleEndian);
        const v = getTagValueOffset(view, entry, tiffStart, littleEndian);
        if (tag === 0x0001) {
          latRef = readAscii(view, v.valueOffset, v.count).toUpperCase() || 'N';
        } else if (tag === 0x0002 && v.count >= 3) {
          latVal = readDms(view, v.valueOffset, littleEndian);
        } else if (tag === 0x0003) {
          lngRef = readAscii(view, v.valueOffset, v.count).toUpperCase() || 'E';
        } else if (tag === 0x0004 && v.count >= 3) {
          lngVal = readDms(view, v.valueOffset, littleEndian);
        } else if (tag === 0x0005 && v.valueOffset < view.byteLength) {
          altRef = view.getUint8(v.valueOffset);
        } else if (tag === 0x0006) {
          altVal = readRational(view, v.valueOffset, littleEndian);
        }
      }
    }

    const parsedDate =
      (dateTimeOriginalStr && parseExifDateString(dateTimeOriginalStr, offsetTimeOriginalStr)) ||
      (dateTimeDigitizedStr && parseExifDateString(dateTimeDigitizedStr, offsetTimeOriginalStr)) ||
      (dateTimeStr && parseExifDateString(dateTimeStr, null)) ||
      null;

    const finalLat =
      latVal !== null && Number.isFinite(latVal) && latVal !== 0
        ? Number(((latRef === 'S' ? -1 : 1) * latVal).toFixed(6))
        : null;
    const finalLng =
      lngVal !== null && Number.isFinite(lngVal) && lngVal !== 0
        ? Number(((lngRef === 'W' ? -1 : 1) * lngVal).toFixed(6))
        : null;
    const finalAlt =
      altVal !== null && Number.isFinite(altVal)
        ? Math.round((altRef === 1 ? -1 : 1) * altVal)
        : null;

    return {
      capturedAt: parsedDate ?? fallback.capturedAt,
      timeSource: parsedDate ? 'exif' : 'file-modified',
      gpsLat: finalLat,
      gpsLng: finalLng,
      altitudeM: finalAlt,
    };
  } catch {
    return fallback;
  }
}
