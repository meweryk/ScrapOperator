/** Сжатие фото на устройстве: длинная сторона до maxSide, JPEG. */
export async function compressImage(file: File, maxSide = 1800, quality = 0.82): Promise<{ image: string; thumb: string; width: number; height: number }> {
  const bmp = await loadBitmap(file);
  const draw = (side: number, q: number) => {
    const k = Math.min(1, side / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bmp, 0, 0, w, h);
    return { url: c.toDataURL('image/jpeg', q), w, h };
  };
  const big = draw(maxSide, quality);
  const small = draw(320, 0.7);
  return { image: big.url, thumb: small.url, width: big.w, height: big.h };
}

async function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
    } catch {
      /* старые браузеры — через <img> */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}
