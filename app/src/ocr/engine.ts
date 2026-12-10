import type { Worker as TWorker } from 'tesseract.js';
import type { OcrWord } from './parse';

/** Режим разбивки страницы Tesseract: авто, таблица (единый блок), разреженный текст. */
export type OcrMode = 'auto' | 'table' | 'sparse';
const PSM: Record<OcrMode, string> = { auto: '3', table: '6', sparse: '11' };

export interface OcrResult {
  text: string;
  words: OcrWord[];
  confidence: number;
}

let workerP: Promise<TWorker> | null = null;
let onProgress: ((p: number, status: string) => void) | null = null;

const asset = (f: string) => new URL(`ocr/${f}`, document.baseURI).href;

function simd(): boolean {
  try {
    // минимальный модуль с инструкцией SIMD (v128) — как в wasm-feature-detect
    return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
  } catch {
    return false;
  }
}

/** Движок грузится один раз и только из файлов приложения (ocr/…), без интернета. */
function getWorker(): Promise<TWorker> {
  if (!workerP) {
    workerP = (async () => {
      const { createWorker, OEM } = await import('tesseract.js');
      return createWorker(['rus', 'eng'], OEM.LSTM_ONLY, {
        workerPath: asset('worker.min.js'),
        workerBlobURL: false,
        corePath: asset(simd() ? 'tesseract-core-simd-lstm.js' : 'tesseract-core-lstm.js'),
        langPath: new URL('ocr', document.baseURI).href,
        gzip: false, // файлы сжаты, но лежат без «.gz» — движок распознаёт сжатие сам
        cacheMethod: 'none',
        logger: (m) => onProgress?.(m.progress ?? 0, m.status ?? ''),
      });
    })();
    workerP.catch(() => (workerP = null));
  }
  return workerP;
}

/** Подготовка снимка: серый, длинная сторона 1600–3000 px (мелкий шрифт скриншотов увеличиваем). */
export async function prepareImage(src: Blob | string): Promise<HTMLCanvasElement> {
  const img = new Image();
  const url = typeof src === 'string' ? src : URL.createObjectURL(src);
  try {
    img.src = url;
    await img.decode();
  } finally {
    if (typeof src !== 'string') URL.revokeObjectURL(url);
  }
  const side = Math.max(img.naturalWidth, img.naturalHeight);
  const k = side < 1600 ? Math.min(3, 1600 / side) : side > 3000 ? 3000 / side : 1;
  const w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h);
  const p = d.data;
  const g = new Float32Array(w * h);
  let sum = 0;
  for (let i = 0, j = 0; i < p.length; i += 4, j++) {
    g[j] = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
    sum += g[j];
  }
  // тёмный фон (скриншоты тёмных программ) — инвертируем
  if (sum / g.length < 110) for (let j = 0; j < g.length; j++) g[j] = 255 - g[j];
  const ink = binarize(g, w, h);
  const lines = removeLines(ink, w, h);
  // фон — белый, текст — оттенки серого как были (сглаживание помогает Tesseract), линии таблиц стёрты
  for (let i = 0, j = 0; i < p.length; i += 4, j++) p[i] = p[i + 1] = p[i + 2] = lines[j] ? 255 : ink[j] ? g[j] : Math.max(g[j], 200);
  ctx.putImageData(d, 0, 0);
  return c;
}

export async function recognize(src: Blob | string, mode: OcrMode, progress?: (p: number, status: string) => void): Promise<OcrResult> {
  onProgress = progress ?? null;
  try {
    const [w, canvas] = await Promise.all([getWorker(), prepareImage(src)]);
    await w.setParameters({ tessedit_pageseg_mode: PSM[mode] as never, preserve_interword_spaces: '1' });
    const { data } = await w.recognize(canvas, {}, { text: true, blocks: true });
    const words: OcrWord[] = [];
    for (const b of data.blocks ?? [])
      for (const p of b.paragraphs)
        for (const l of p.lines)
          for (const wd of l.words) if (wd.text.trim()) words.push({ text: wd.text.trim(), x0: wd.bbox.x0, y0: wd.bbox.y0, x1: wd.bbox.x1, y1: wd.bbox.y1 });
    return { text: data.text, words, confidence: data.confidence };
  } finally {
    onProgress = null;
  }
}

export const STATUS_RU: Record<string, string> = {
  'loading tesseract core': 'Загрузка движка распознавания',
  'initializing tesseract': 'Запуск движка',
  'loading language traineddata': 'Загрузка словарей (рус+англ)',
  'initializing api': 'Подготовка',
  'recognizing text': 'Распознаю текст',
};

/** Бинаризация Брэдли (локальный порог по среднему окна): тени и неровный свет на фото не мешают. */
export function binarize(g: Float32Array, w: number, h: number): Uint8Array {
  const S = Math.max(16, Math.round(Math.max(w, h) / 16)), r = S >> 1, t = 0.15;
  const ii = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += g[y * w + x];
      ii[(y + 1) * (w + 1) + x + 1] = ii[y * (w + 1) + x + 1] + row;
    }
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const n = (x1 - x0) * (y1 - y0);
      const s = ii[y1 * (w + 1) + x1] - ii[y0 * (w + 1) + x1] - ii[y1 * (w + 1) + x0] + ii[y0 * (w + 1) + x0];
      out[y * w + x] = g[y * w + x] * n < s * (1 - t) ? 1 : 0;
    }
  }
  return out;
}

/** Убирает линии таблицы (длинные горизонтальные и вертикальные отрезки) — рамки ячеек сбивают распознавание. */
export function removeLines(ink: Uint8Array, w: number, h: number) {
  const Lh = Math.max(40, Math.round(w / 10)), Lv = Math.max(40, Math.round(h / 8));
  const kill = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let x = 0;
    while (x < w) {
      if (!ink[y * w + x]) { x++; continue; }
      let e = x;
      while (e < w && ink[y * w + e]) e++;
      if (e - x >= Lh) for (let k = x; k < e; k++) kill[y * w + k] = 1;
      x = e;
    }
  }
  for (let x = 0; x < w; x++) {
    let y = 0;
    while (y < h) {
      if (!ink[y * w + x]) { y++; continue; }
      let e = y;
      while (e < h && ink[e * w + x]) e++;
      if (e - y >= Lv) for (let k = y; k < e; k++) kill[k * w + x] = 1;
      y = e;
    }
  }
  // расширяем на пиксель — убрать сглаженные края линий
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (kill[y * w + x]) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h) out[Y * w + X] = 1; }
  for (let i = 0; i < ink.length; i++) if (out[i]) ink[i] = 0;
  return out;
}
