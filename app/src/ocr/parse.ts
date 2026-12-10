import { ELEMENTS, type Element } from '../calc/elements';
import type { Chem } from '../db/db';

/** Слово, распознанное на снимке, с рамкой в пикселях. */
export interface OcrWord {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface OcrRow {
  words: OcrWord[];
  text: string;
}

/** Вариант химсостава, найденный на снимке (строка таблицы, проба и т. п.). */
export interface ChemCandidate {
  label: string;
  chem: Chem;
  /** Элементы, которых нет в расчёте (S, N, B…) — показываются для сведения */
  extra: Record<string, number>;
  source: 'table' | 'inline' | 'column';
}

/* ---------------- строки ---------------- */

/** Собирает слова в строки по вертикали (не зависит от того, как Tesseract разбил страницу на блоки). */
export function groupRows(words: OcrWord[]): OcrRow[] {
  const ws = [...words].sort((a, b) => (a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2);
  const rows: { words: OcrWord[]; y0: number; y1: number }[] = [];
  for (const w of ws) {
    const yc = (w.y0 + w.y1) / 2;
    const r = rows[rows.length - 1];
    if (r && yc >= r.y0 && yc <= r.y1) {
      r.words.push(w);
      // строка «растёт» не больше, чем на полвысоты слова — чтобы не склеивать соседние
      const hh = (w.y1 - w.y0) / 4;
      r.y0 = Math.min(r.y0, w.y0 + hh);
      r.y1 = Math.max(r.y1, w.y1 - hh);
    } else {
      const hh = (w.y1 - w.y0) / 4;
      rows.push({ words: [w], y0: w.y0 + hh, y1: w.y1 - hh });
    }
  }
  return rows.map((r) => {
    const sorted = r.words.sort((a, b) => a.x0 - b.x0);
    return { words: sorted, text: sorted.map((w) => w.text).join(' ') };
  });
}

/** Строки из простого текста (без координат): слова размещаются условно по порядку. */
export function rowsFromText(text: string): OcrRow[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+$/, ''))
    .filter((line) => line.trim())
    .map((line) => {
      // колонки в тексте выровнены пробелами — сохраняем позицию символа как x
      const words: OcrWord[] = [];
      const re = /\S+/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(line))) words.push({ text: m[0], x0: m.index * 10, x1: (m.index + m[0].length) * 10, y0: 0, y1: 10 });
      return { words, text: line.trim().replace(/\s+/g, ' ') };
    });
}

/* ---------------- элементы и числа ---------------- */

const CYR2LAT: Record<string, string> = {
  А: 'A', В: 'B', С: 'C', Е: 'E', Н: 'H', К: 'K', М: 'M', О: 'O', Р: 'P', Т: 'T', Х: 'X', І: 'I',
  а: 'a', с: 'c', е: 'e', о: 'o', р: 'p', х: 'x', у: 'y', г: 'r', п: 'n', і: 'i', ї: 'i', ь: 'b', к: 'k', т: 't', м: 'm', и: 'u', л: 'l',
};

/** Прочие элементы химанализа, которые не участвуют в расчёте. */
const OTHER = ['S', 'N', 'B', 'Fe', 'Ca', 'Pb', 'Sn', 'As', 'Zr', 'Ce', 'Mg', 'Sb', 'Bi', 'Zn', 'Ta', 'Se', 'Te'];
const ALL = [...ELEMENTS, ...OTHER] as string[];
const BY_LOWER = new Map(ALL.map((e) => [e.toLowerCase(), e]));

const RU_NAMES: [string, string][] = [
  ['углер', 'C'], ['кремн', 'Si'], ['марган', 'Mn'], ['фосф', 'P'], ['сера', 'S'], ['серa', 'S'], ['хром', 'Cr'], ['никел', 'Ni'],
  ['медь', 'Cu'], ['молиб', 'Mo'], ['вольф', 'W'], ['ванад', 'V'], ['титан', 'Ti'], ['алюм', 'Al'], ['ниоб', 'Nb'], ['кобал', 'Co'],
  ['азот', 'N'], ['бор', 'B'],
];

const strip = (t: string) => t.replace(/^[\s([{|"'«]+|[\s)\]}|"'»:;,.=%*]+$/g, '').replace(/,?%$/, '');

/** Символ элемента по слову (учитывает кириллицу вместо латиницы и типичные ошибки распознавания). */
export function elementOf(token: string): string | null {
  const raw = strip(token);
  if (!raw) return null;
  const low = raw.toLowerCase();
  for (const [p, e] of RU_NAMES) if (low.startsWith(p) && (p !== 'бор' || low.length <= 4)) return e;
  if (raw.length > 2) return null;
  const t = [...raw].map((ch) => CYR2LAT[ch] ?? ch).join('');
  if (!/^[A-Za-z][A-Za-z1|]?$/.test(t)) return null;
  if (ALL.includes(t)) return t;
  if (t.length === 1) return null; // одиночная строчная буква — не элемент
  if (t[0] !== t[0].toUpperCase()) return null;
  // «SI», «MN», «CR» — заглавными; «AI»/«Al», «Sl»/«Si» — путаница l/I/1
  const direct = BY_LOWER.get(t.toLowerCase());
  if (direct) return direct;
  if (/[lI1|]/.test(t[1])) {
    for (const c of ['i', 'l']) {
      const e = BY_LOWER.get((t[0] + c).toLowerCase());
      if (e) return e;
    }
  }
  return null;
}

/** Число из слова: «0,12», «.012», «<0.005», «O.15» (буква O вместо нуля), «0.12%». */
export function numberOf(token: string): number | null {
  let t = token.trim().replace(/^[<>≤≥~(]+/, '').replace(/[%)*;:]+$/, '').replace(/[.,]$/, '');
  if (!t || !/\d/.test(t)) return null;
  t = t.replace(/[OoОо]/g, '0').replace(/[lI|]/g, '1').replace(',', '.');
  if (t.startsWith('.')) t = '0' + t;
  // «024» — потерянная запятая мелкого шрифта: 0,24
  if (/^0\d+$/.test(t)) t = '0.' + t.slice(1);
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const v = parseFloat(t);
  return isFinite(v) ? v : null;
}

/** «C=0.12», «Mn:0,55», «Si-0.3» в одном слове. */
function glued(token: string): [string, number] | null {
  const m = /^([A-Za-zА-Яа-яЁё]{1,2})[=:\-]([<>≤]?[\dOоО.,]+%?)$/.exec(token.trim().replace(/[;,]$/, ''));
  if (!m) return null;
  const e = elementOf(m[1]);
  const v = numberOf(m[2]);
  return e && v !== null ? [e, v] : null;
}

const HEADER_FIX: Record<string, string> = { '№': 'Ni', '5': 'S', $: 'S', '8': 'S' };

const isAppEl = (e: string): e is Element => (ELEMENTS as readonly string[]).includes(e);

function put(c: ChemCandidate, e: string, v: number) {
  if (!(v >= 0 && v <= 100)) return;
  if (isAppEl(e)) {
    if (c.chem[e] === undefined) c.chem[e] = v;
  } else if (c.extra[e] === undefined) c.extra[e] = v;
}

const count = (c: ChemCandidate) => Object.keys(c.chem).length;

/* ---------------- химсостав ---------------- */

/**
 * Ищет на снимке химсостав. Понимает:
 *  - таблицу с шапкой из символов элементов (C Si Mn … ) и строками-пробами под ней;
 *  - записи в строку: «C 0,12 Si 0,25 Mn 0,55» или «C=0.12; Mn=0.55»;
 *  - столбец: по строке на элемент («Углерод 0,12» / «Cr 12,5 12,7» — несколько проб).
 */
export function parseChem(rows: OcrRow[]): ChemCandidate[] {
  const out: ChemCandidate[] = [];
  const used = new Set<number>();

  // 1) таблицы с шапкой
  for (let i = 0; i < rows.length; i++) {
    const els = rows[i].words.map((w) => (numberOf(w.text) === null ? elementOf(w.text) : null));
    // в шапке между элементами: «№» — это Ni, «5»/«$» — S (типичные ошибки распознавания)
    rows[i].words.forEach((w, k) => {
      if (!els[k] && HEADER_FIX[w.text] && els[k - 1]) {
        const next = rows[i].words[k + 1]?.text;
        if (next === undefined || els[k + 1] || HEADER_FIX[next]) els[k] = HEADER_FIX[w.text];
      }
    });
    const cols = rows[i].words
      .map((w, k) => ({ w, e: els[k] }))
      .filter((x): x is { w: OcrWord; e: string } => !!x.e);
    const uniq = new Set(cols.map((c) => c.e));
    if (uniq.size < 3) continue;
    used.add(i);
    const xc = (w: OcrWord) => (w.x0 + w.x1) / 2;
    const centers = cols.map((c) => xc(c.w));
    const gaps = centers.slice(1).map((x, k) => x - centers[k]).filter((g) => g > 0).sort((a, b) => a - b);
    const gap = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 100;
    for (let j = i + 1; j < rows.length; j++) {
      const r = rows[j];
      // следующая шапка — конец таблицы
      if (new Set(r.words.map((w) => elementOf(w.text)).filter((e) => e && !numberOf(e))).size >= 3) break;
      const c: ChemCandidate = { label: '', chem: {}, extra: {}, source: 'table' };
      const taken = new Map<number, number>(); // колонка → расстояние
      const label: string[] = [];
      for (const w of r.words) {
        const v = numberOf(w.text);
        const x = xc(w);
        let best = -1, dist = Infinity;
        centers.forEach((cx, k) => {
          const overlap = Math.min(w.x1, cols[k].w.x1 + gap * 0.3) - Math.max(w.x0, cols[k].w.x0 - gap * 0.3);
          const d = overlap > 0 ? Math.abs(x - cx) * 0.5 : Math.abs(x - cx);
          if (d < dist) { dist = d; best = k; }
        });
        if (v !== null && best >= 0 && dist < gap * 0.6) {
          const prev = taken.get(best);
          if (prev === undefined || dist < prev) {
            taken.set(best, dist);
            const e = cols[best].e;
            if (isAppEl(e)) c.chem[e] = v; else c.extra[e] = v;
          }
        } else if (x < centers[0] - gap * 0.4) label.push(w.text);
      }
      if (Object.keys(c.chem).length + Object.keys(c.extra).length >= 2) {
        used.add(j);
        c.label = label.join(' ') || `Строка ${out.filter((o) => o.source === 'table').length + 1}`;
        out.push(c);
      }
    }
  }

  // 2) записи в строку и 3) столбцом
  const column: ChemCandidate[] = [];
  rows.forEach((r, i) => {
    if (used.has(i)) return;
    const ws = r.words.map((w) => w.text);
    const pairs: [string, number[]][] = [];
    for (let k = 0; k < ws.length; k++) {
      const g = glued(ws[k]);
      if (g) { pairs.push([g[0], [g[1]]]); continue; }
      const e = elementOf(ws[k]);
      if (!e || numberOf(ws[k]) !== null) continue;
      const nums: number[] = [];
      let m = k + 1;
      while (m < ws.length && /^[=:\-–—%]+$/.test(ws[m])) m++;
      while (m < ws.length) {
        const v = numberOf(ws[m]);
        if (v === null) break;
        nums.push(v);
        m++;
      }
      if (nums.length) { pairs.push([e, nums]); k = m - 1; }
    }
    if (pairs.length >= 2) {
      const c: ChemCandidate = { label: r.text.length > 40 ? r.text.slice(0, 40) + '…' : r.text, chem: {}, extra: {}, source: 'inline' };
      pairs.forEach(([e, v]) => put(c, e, v[0]));
      if (count(c) + Object.keys(c.extra).length >= 2) out.push(c);
    } else if (pairs.length === 1) {
      const [e, nums] = pairs[0];
      nums.forEach((v, n) => {
        column[n] ??= { label: nums.length > 1 || column.length > 1 ? `Столбец ${n + 1}` : 'По строкам', chem: {}, extra: {}, source: 'column' };
        put(column[n], e, v);
      });
    }
  });
  column.forEach((c, n) => {
    if (column.length > 1) c.label = `Столбец ${n + 1}`;
    if (count(c) + Object.keys(c.extra).length >= 2) out.push(c);
  });
  return out.filter((c) => count(c) > 0);
}

/** Вариант по умолчанию: с наибольшим числом элементов расчёта, из равных — последний (свежая проба). */
export function bestCandidate(list: ChemCandidate[]): number {
  let b = -1;
  list.forEach((c, i) => {
    if (b === -1 || count(c) >= count(list[b])) b = i;
  });
  return b;
}

/* ---------------- добавки (из заводских программ, накладных) ---------------- */

export interface CatalogItem {
  id: string;
  name: string;
  /** Дополнительные названия для поиска (например, «Феррохром» у марки ФХ800) */
  alt?: string[];
  kind: 'scrap' | 'ferro';
  source: 'scrap' | 'ferro';
  chem: Chem;
}

export interface AdditionCandidate {
  /** Текст строки со снимка */
  line: string;
  name: string;
  mass: number;
  unit: 'kg' | 't';
  match?: CatalogItem;
}

const LAT2CYR: Record<string, string> = { a: 'а', c: 'с', e: 'е', o: 'о', p: 'р', x: 'х', y: 'у', k: 'к', m: 'м', t: 'т', h: 'н', b: 'в' };
/** Нормализация названий: строчные, латиница-двойник → кириллица, без пробелов и знаков. */
export const normName = (s: string) =>
  [...s.toLowerCase()].map((ch) => LAT2CYR[ch] ?? ch).join('').replace(/[\s\-–—_.,:;"'«»()[\]/\\№#]+/g, '').replace(/ё/g, 'е')
    // буквы-двойники цифр рядом с цифрами: «ФСб5» → фс65, «ФМо60» и OCR «ФМ060» → одно и то же
    .replace(/[бзоч](?=\d)|(?<=\d)[бзоч]/g, (ch) => DIGIT_LIKE[ch]);
const DIGIT_LIKE: Record<string, string> = { б: '6', з: '3', о: '0', ч: '4' };

const KG = /^(кг|kg|кг\.)$/i;
const TN = /^(т|t|тн|тонн|т\.)$/i;
const SKIP = /^(итого|всего|наименование|материал|№|дата|плавка|сумма)/i;

/** Строки «материал … масса [кг|т]» → добавки; материал ищется в справочниках. */
export function parseAdditions(rows: OcrRow[], catalog: CatalogItem[]): AdditionCandidate[] {
  const keys = catalog
    .flatMap((c) => [c.name, ...(c.alt ?? [])].map((n) => ({ key: normName(n), item: c })))
    .filter((k) => k.key.length >= 2)
    .sort((a, b) => b.key.length - a.key.length);
  const headerUnit = rows.some((r) => r.words.some((w) => /кг|kg/i.test(w.text))) ? 'kg' : undefined;
  const out: AdditionCandidate[] = [];
  for (const r of rows) {
    const ws = r.words.map((w) => w.text);
    // масса — последнее число в строке (единицы — следом за ним)
    let mi = -1;
    for (let k = ws.length - 1; k >= 0; k--) if (numberOf(ws[k]) !== null) { mi = k; break; }
    if (mi < 1) continue;
    const mass = numberOf(ws[mi])!;
    if (!(mass > 0)) continue;
    const nameWords = ws.slice(0, mi).filter((w, k) => !(k === 0 && /^\d+[.)]?$/.test(w)));
    // числа между названием и массой (цена, № партии) в название не берём, кроме «ФХ 800»
    const name = nameWords.join(' ').replace(/\s+/g, ' ').trim();
    if (!/[A-Za-zА-Яа-яЁё]/.test(name) || SKIP.test(name)) continue;
    const after = ws[mi + 1] ?? '';
    const unit: 'kg' | 't' = KG.test(after) ? 'kg' : TN.test(after) ? 't' : headerUnit ?? (mass >= 20 ? 'kg' : 't');
    const n = normName(name);
    const tokens = name.split(/\s+/).map(normName);
    let hit = keys.find((k) => tokens.includes(k.key) || (k.key.length >= 4 && n.includes(k.key)) || (n.length >= 4 && k.key.startsWith(n)));
    // нечёткое совпадение: «ФСб5» → ФС65, «OMH78» → ФМн78
    if (!hit) {
      let best = Infinity;
      for (const k of keys) {
        if (k.key.length < 4) continue;
        const lim = k.key.length >= 7 ? 2 : 1;
        for (const t of [...tokens, n]) {
          const d = lev(t, k.key, lim);
          if (d <= lim && d < best) { best = d; hit = k; }
        }
      }
    }
    if (!hit && !/[A-Za-zА-Яа-яЁё]{2,}/.test(name)) continue;
    out.push({ line: r.text, name, mass, unit, match: hit?.item });
  }
  return out;
}

/** Расстояние Левенштейна (с ранним выходом, если больше lim). */
function lev(a: string, b: string, lim: number): number {
  if (Math.abs(a.length - b.length) > lim) return lim + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > lim) return lim + 1;
    prev = cur;
  }
  return prev[b.length];
}
