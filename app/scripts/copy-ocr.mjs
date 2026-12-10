// Копирует движок распознавания (Tesseract) и словари rus+eng в public/ocr,
// чтобы распознавание работало без интернета — и в веб-версии, и в APK.
import { copyFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(root, 'package.json'));
const pkgDir = (name) => dirname(require.resolve(`${name}/package.json`));
const out = join(root, 'public', 'ocr');
mkdirSync(out, { recursive: true });

const files = [
  [join(pkgDir('tesseract.js'), 'dist', 'worker.min.js'), 'worker.min.js'],
  ...['tesseract-core-simd-lstm', 'tesseract-core-lstm'].flatMap((n) => [
    [join(pkgDir('tesseract.js-core'), `${n}.js`), `${n}.js`],
    [join(pkgDir('tesseract.js-core'), `${n}.wasm`), `${n}.wasm`],
  ]),
  ...['rus', 'eng'].map((l) => [join(pkgDir(`@tesseract.js-data/${l}`), '4.0.0_best_int', `${l}.traineddata.gz`), `${l}.traineddata`]), // сжатый gzip, но без «.gz»: сборка Android переименовывает .gz-ресурсы
];
for (const [src, name] of files) {
  const dst = join(out, name);
  if (existsSync(dst) && statSync(dst).size === statSync(src).size) continue;
  copyFileSync(src, dst);
}
console.log(`OCR: ${files.length} файлов в public/ocr`);
