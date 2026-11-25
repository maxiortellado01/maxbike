export async function compressPhotoToDataUrl(file: File, maxBytes = 280000): Promise<string> {
  const imageBitmap = await createImageBitmap(file);
  const maxDimension = 1600;
  let width = imageBitmap.width;
  let height = imageBitmap.height;

  if (width > maxDimension || height > maxDimension) {
    if (width >= height) {
      height = Math.round((height * maxDimension) / width);
      width = maxDimension;
    } else {
      width = Math.round((width * maxDimension) / height);
      height = maxDimension;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el compresor de imagen.');
  }
  ctx.drawImage(imageBitmap, 0, 0, width, height);
  imageBitmap.close();

  let quality = 0.8;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  while (dataUrl.length > maxBytes && quality > 0.35) {
    quality -= 0.1;
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }

  if (dataUrl.length > maxBytes) {
    // Secondary downscale if still too large
    canvas.width = Math.round(width * 0.7);
    canvas.height = Math.round(height * 0.7);
    const ctx2 = canvas.getContext('2d');
    if (ctx2) {
      const img = new Image();
      await new Promise<void>((res, rej) => {
        img.onload = () => res();
        img.onerror = () => rej();
        img.src = dataUrl;
      });
      ctx2.drawImage(img, 0, 0, canvas.width, canvas.height);
      dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    }
  }

  return dataUrl;
}
