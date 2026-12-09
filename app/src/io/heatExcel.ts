import type { Workbook, Worksheet } from 'exceljs';
import { ELEMENTS, FE_RECOVERY_DEFAULT, recoveryFor, type RecoveryTable } from '../calc';
import { chemVec, computeStages, type Heat } from '../heat/model';

const N = ELEMENTS.length; // 14
/** Буква столбца по номеру (1 → A). */
export const col = (n: number): string => {
  let s = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};

const HEAD = { bold: true };
const FILL_HEAD = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFEFF2F6' } };
const FILL_INPUT = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFFFF7E6' } };
const sheetName = (s: string) => s.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31);

function header(ws: Worksheet, row: number, values: (string | number)[]) {
  const r = ws.getRow(row);
  values.forEach((v, i) => {
    const c = r.getCell(i + 1);
    c.value = v;
    c.font = HEAD;
    c.fill = FILL_HEAD;
  });
}

/**
 * Книга Excel по плавке с живыми формулами: можно менять массы, химсостав и усвоение
 * и досчитывать самостоятельно. Принципы расчёта те же, что в программе.
 */
export async function heatWorkbook(h: Heat, rec: RecoveryTable, procName: (id: string) => string): Promise<Workbook> {
  const { Workbook } = await import('exceljs');
  const wb = new Workbook();
  wb.creator = 'ScrapOperator';
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;
  const calc = computeStages(h, rec);

  /* ---- Паспорт ---- */
  const ps = wb.addWorksheet('Паспорт');
  ps.getColumn(1).width = 24;
  ps.getCell('A1').value = `Плавка № ${h.number}`;
  ps.getCell('A1').font = { bold: true, size: 14 };
  const pass: [string, string | number][] = [
    ['Номер плавки', h.number],
    ['Плавильная карта', h.meltCard ?? ''],
    ['Дата', h.date],
    ['Начало плавки', h.startTime ?? ''],
    ['Конец плавки', h.endTime ?? ''],
    ['Печь / агрегат', h.furnace ?? ''],
    ['Марка стали', h.grade],
    ['Процесс', procName(h.method)],
    ['Внёс / изменил', h.author ?? ''],
  ];
  pass.forEach(([k, v], i) => {
    ps.getCell(3 + i, 1).value = k;
    ps.getCell(3 + i, 1).font = HEAD;
    ps.getCell(3 + i, 2).value = v;
  });
  const CH = 14; // строка заголовка химсостава
  header(ps, CH, ['Химсостав по ТУ, %', ...ELEMENTS]);
  const min = chemVec(h.min), max = chemVec(h.max);
  ps.getCell(CH + 1, 1).value = 'min';
  ps.getCell(CH + 2, 1).value = 'max';
  ps.getCell(CH + 3, 1).value = 'Цель (ниже среднего)';
  for (let i = 0; i < N; i++) {
    const c = col(i + 2);
    ps.getCell(`${c}${CH + 1}`).value = min[i] || null;
    ps.getCell(`${c}${CH + 2}`).value = max[i] || null;
    ps.getCell(`${c}${CH + 1}`).fill = FILL_INPUT;
    ps.getCell(`${c}${CH + 2}`).fill = FILL_INPUT;
    ps.getCell(`${c}${CH + 3}`).value = { formula: `IF(${c}${CH + 1}>0,(7*${c}${CH + 1}+3*${c}${CH + 2})/10,${c}${CH + 2})` };
  }
  ps.getCell(CH + 4, 1).value = 'Цель = (7·min + 3·max)/10; если min не задан — max.';
  ps.getCell(CH + 4, 1).font = { italic: true, color: { argb: 'FF777777' } };

  const PL = CH + 7;
  ps.getCell(PL, 1).value = 'План';
  ps.getCell(PL, 1).font = HEAD;
  const k = h.plan.perTonGood;
  const planRows: [string, number | { formula: string }][] = [
    ['Годное, т', h.plan.good],
    ['Недоливок, кг/т годного', k.shortPour],
    ['Литники, кг/т', k.gates],
    ['Скрап разливки, кг/т', k.pourScrap],
    ['Скрап из шлака, кг/т', k.slagScrap],
    ['Угар, кг/т', k.burn],
    ['Шихта и ферросплавы, т', { formula: `B${PL + 1}*(1+(B${PL + 2}+B${PL + 3}+B${PL + 4}+B${PL + 5}+B${PL + 6})/1000)` }],
    ['Жидкий металл, т', { formula: `B${PL + 7}-B${PL + 1}*B${PL + 6}/1000` }],
  ];
  planRows.forEach(([n, v], i) => {
    ps.getCell(PL + 1 + i, 1).value = n;
    ps.getCell(PL + 1 + i, 2).value = v;
    if (i < 6) ps.getCell(PL + 1 + i, 2).fill = FILL_INPUT;
  });

  /* ---- Этапы ---- */
  // столбцы: A материал, B партия, C вид, D масса, E засор, F нетто, G..T %, U..AH масса эл., AI прогноз массы
  const PCT0 = 7, MASS0 = PCT0 + N, FC = MASS0 + N; // 7, 21, 35
  const stageRefs: { sheet: string; totRow: number; sampleRow: number }[] = [];
  h.stages.forEach((st, si) => {
    const c = calc[si];
    const name = sheetName(`${si + 1} ${st.name}`);
    const ws = wb.addWorksheet(name);
    ws.getColumn(1).width = 26;
    ws.getCell('A1').value = `${st.name} — процесс «${procName(st.method)}»`;
    ws.getCell('A1').font = { bold: true, size: 13 };
    header(ws, 2, ['Усвоение', '', '', '', '', '', ...ELEMENTS]);
    const Ks = recoveryFor(rec, st.method, 'scrap'), Kf = recoveryFor(rec, st.method, 'ferro');
    ws.getCell('A3').value = 'K из шихты';
    ws.getCell('A4').value = 'K из ферросплавов';
    ws.getCell('A5').value = 'K железа';
    for (let i = 0; i < N; i++) {
      ws.getCell(3, PCT0 + i).value = Ks[i];
      ws.getCell(4, PCT0 + i).value = Kf[i];
      ws.getCell(3, PCT0 + i).fill = FILL_INPUT;
      ws.getCell(4, PCT0 + i).fill = FILL_INPUT;
    }
    ws.getCell(5, PCT0).value = FE_RECOVERY_DEFAULT;
    ws.getCell(5, PCT0).fill = FILL_INPUT;

    const H = 7;
    header(ws, H, ['Материал', 'Партия', 'Вид', 'Масса, т', 'Засор, %', 'Нетто, т', ...ELEMENTS.map((e) => `${e}, %`), ...ELEMENTS.map((e) => `${e}, т`), 'Прогноз в расплав, т']);
    const first = H + 1;
    const n = Math.max(st.additions.length, 1);
    const last = first + n - 1 + 5; // 5 запасных строк для своих добавок
    for (let r = first; r <= last; r++) {
      const a = st.additions[r - first];
      if (a) {
        ws.getCell(r, 1).value = a.name;
        ws.getCell(r, 2).value = a.batch ?? '';
        ws.getCell(r, 3).value = a.kind === 'ferro' ? 'ферро' : 'шихта';
        ws.getCell(r, 4).value = a.mass;
        ws.getCell(r, 5).value = a.contamination || 0;
        const v = chemVec(a.chem);
        for (let i = 0; i < N; i++) ws.getCell(r, PCT0 + i).value = v[i] || null;
      }
      ws.getCell(r, 6).value = { formula: `IF(D${r}="","",D${r}*(100-E${r})/100)` };
      for (let i = 0; i < N; i++) {
        const p = col(PCT0 + i);
        ws.getCell(r, MASS0 + i).value = { formula: `IF(D${r}="","",F${r}*N(${p}${r})/100)` };
      }
      const sp = `${col(MASS0)}${r}:${col(MASS0 + N - 1)}${r}`;
      ws.getCell(r, FC).value = {
        formula: `IF(D${r}="","",F${r}*(100-SUM(${col(PCT0)}${r}:${col(PCT0 + N - 1)}${r}))/100*$${col(PCT0)}$5+IF(C${r}="ферро",SUMPRODUCT(${sp},$${col(PCT0)}$4:$${col(PCT0 + N - 1)}$4),SUMPRODUCT(${sp},$${col(PCT0)}$3:$${col(PCT0 + N - 1)}$3)))`,
      };
      for (let cc = 1; cc <= 5; cc++) ws.getCell(r, cc).fill = FILL_INPUT;
      for (let i = 0; i < N; i++) ws.getCell(r, PCT0 + i).fill = FILL_INPUT;
    }
    const T = last + 2; // итого
    const rng = (cn: number) => `${col(cn)}${first}:${col(cn)}${last}`;
    ws.getCell(T, 1).value = 'Итого добавки';
    ws.getCell(T, 4).value = { formula: `SUM(${rng(4)})` };
    ws.getCell(T, 6).value = { formula: `SUM(${rng(6)})` };
    for (let i = 0; i < N; i++) {
      ws.getCell(T, MASS0 + i).value = { formula: `SUM(${rng(MASS0 + i)})` };
      ws.getCell(T, PCT0 + i).value = { formula: `IF($F${T}>0,${col(MASS0 + i)}${T}/$F${T}*100,"")` };
    }
    ws.getCell(T, FC).value = { formula: `SUM(${rng(FC)})` };

    const S = T + 1; // начало этапа
    ws.getCell(S, 1).value = si === 0 ? 'Начало этапа' : c.startFrom === 'sample' ? 'Начало этапа (проба пред. этапа)' : 'Начало этапа (прогноз пред. этапа)';
    const prev = stageRefs[si - 1];
    if (prev && c.startFrom === 'sample') {
      ws.getCell(S, 6).value = { formula: `'${prev.sheet}'!F${prev.sampleRow}` };
      for (let i = 0; i < N; i++) ws.getCell(S, MASS0 + i).value = { formula: `'${prev.sheet}'!${col(MASS0 + i)}${prev.sampleRow + 1}` };
    } else if (prev) {
      // строка «Прогноз, т» предыдущего этапа = строка пробы − 3
      ws.getCell(S, 6).value = { formula: `'${prev.sheet}'!F${prev.sampleRow - 3}` };
      for (let i = 0; i < N; i++) ws.getCell(S, MASS0 + i).value = { formula: `'${prev.sheet}'!${col(MASS0 + i)}${prev.sampleRow - 3}` };
    } else {
      ws.getCell(S, 6).value = 0;
      for (let i = 0; i < N; i++) ws.getCell(S, MASS0 + i).value = 0;
    }

    const P = S + 1; // прогноз, т
    ws.getCell(P, 1).value = 'Прогноз, т';
    ws.getCell(P, 6).value = { formula: `F${S}+${col(FC)}${T}` };
    for (let i = 0; i < N; i++) {
      const m = col(MASS0 + i);
      ws.getCell(P, MASS0 + i).value = {
        formula: `${m}${S}+SUMPRODUCT(--(C${first}:C${last}<>"ферро"),${m}${first}:${m}${last})*${col(PCT0 + i)}$3+SUMPRODUCT(--(C${first}:C${last}="ферро"),${m}${first}:${m}${last})*${col(PCT0 + i)}$4`,
      };
    }
    const PP = P + 1;
    ws.getCell(PP, 1).value = 'Прогноз, %';
    for (let i = 0; i < N; i++) ws.getCell(PP, PCT0 + i).value = { formula: `IF($F${P}>0,${col(MASS0 + i)}${P}/$F${P}*100,"")` };

    const SA = PP + 2; // проба
    ws.getCell(SA, 1).value = st.kind === 'pour' ? 'Ковшевая проба' : st.kind === 'melt' ? 'Полупродукт (проба)' : 'Проба';
    ws.getCell(SA, 1).font = HEAD;
    ws.getCell(SA, 6).value = st.sample?.mass || null;
    ws.getCell(SA, 6).fill = FILL_INPUT;
    const sv = chemVec(st.sample?.chem);
    for (let i = 0; i < N; i++) {
      ws.getCell(SA, PCT0 + i).value = sv[i] || null;
      ws.getCell(SA, PCT0 + i).fill = FILL_INPUT;
    }
    ws.getCell(SA + 1, 1).value = 'Проба, т';
    for (let i = 0; i < N; i++) ws.getCell(SA + 1, MASS0 + i).value = { formula: `$F${SA}*N(${col(PCT0 + i)}${SA})/100` };
    ws.getCell(SA + 2, 1).value = 'Прогноз − факт, кг';
    ws.getCell(SA + 2, 6).value = { formula: `IF(N(F${SA})>0,(F${P}-F${SA})*1000,"")` };
    for (let i = 0; i < N; i++) ws.getCell(SA + 2, MASS0 + i).value = { formula: `IF(N($F${SA})>0,(${col(MASS0 + i)}${P}-${col(MASS0 + i)}${SA + 1})*1000,"")` };
    ws.getCell(SA + 3, 1).value = 'Угар на этапе, %';
    ws.getCell(SA + 3, 6).value = { formula: `IF(N(F${SA})>0,(F${S}+F${T}-F${SA})/(F${S}+F${T})*100,"")` };
    [T, S, P, PP, SA + 1, SA + 2, SA + 3].forEach((r) => (ws.getCell(r, 1).font = HEAD));
    ws.views = [{ state: 'frozen', xSplit: 1, ySplit: H }];
    stageRefs.push({ sheet: name, totRow: T, sampleRow: SA });
  });

  /* ---- Итоги ---- */
  const ts = wb.addWorksheet('Итоги');
  ts.getColumn(1).width = 30;
  ts.getCell('A1').value = `Итоги плавки № ${h.number}`;
  ts.getCell('A1').font = { bold: true, size: 14 };
  header(ts, 3, ['Слиток / изложница', 'Кол-во, шт', 'Масса, т']);
  const ing = h.results.ingots.length ? h.results.ingots : [{ id: '', name: '', count: 0, weight: 0 }];
  const i0 = 4, i1 = i0 + ing.length - 1 + 3;
  for (let r = i0; r <= i1; r++) {
    const g = ing[r - i0];
    if (g && (g.name || g.weight)) {
      ts.getCell(r, 1).value = g.name;
      ts.getCell(r, 2).value = g.count;
      ts.getCell(r, 3).value = g.weight;
    }
    [1, 2, 3].forEach((cc) => (ts.getCell(r, cc).fill = FILL_INPUT));
  }
  const R = i1 + 2;
  const rows: [string, number | { formula: string }][] = [
    ['Годное, т', { formula: `SUM(C${i0}:C${i1})` }],
    ['Слитков, шт', { formula: `SUM(B${i0}:B${i1})` }],
    ['Недоливы, т', h.results.shortPour],
    ['Литники, т', h.results.gates],
    ['Скрап разливки, т', h.results.pourScrap],
    ['Скрап из шлака, т', h.results.slagScrap],
    ['Металл с плавки, т', { formula: `B${R}+B${R + 2}+B${R + 3}+B${R + 4}+B${R + 5}` }],
    ['Загружено нетто, т', { formula: stageRefs.map((s) => `'${s.sheet}'!F${s.totRow}`).join('+') || '0' }],
    ['Угар, т', { formula: `IF(B${R + 6}>0,B${R + 7}-B${R + 6},"")` }],
    ['Угар, % от завалки нетто', { formula: `IF(AND(B${R + 6}>0,B${R + 7}>0),(B${R + 7}-B${R + 6})/B${R + 7}*100,"")` }],
    ['Выход годного, %', { formula: `IF(B${R + 7}>0,B${R}/B${R + 7}*100,"")` }],
  ];
  rows.forEach(([n, v], i) => {
    ts.getCell(R + i, 1).value = n;
    ts.getCell(R + i, 1).font = HEAD;
    ts.getCell(R + i, 2).value = v;
    if (i >= 2 && i <= 5) ts.getCell(R + i, 2).fill = FILL_INPUT;
  });
  const E = R + rows.length + 2;
  header(ts, E, ['Баланс элементов', 'Внесено, кг', 'Проба, %', 'В металле, кг', 'Потери, кг', 'Потери, %', 'Усвоение факт']);
  // последняя проба
  let lastSample = -1;
  h.stages.forEach((s, j) => s.sample && s.sample.mass > 0 && (lastSample = j));
  ELEMENTS.forEach((e, i) => {
    const r = E + 1 + i;
    ts.getCell(r, 1).value = e;
    ts.getCell(r, 2).value = { formula: `(${stageRefs.map((s) => `'${s.sheet}'!${col(MASS0 + i)}${s.totRow}`).join('+')})*1000` };
    if (lastSample >= 0) ts.getCell(r, 3).value = { formula: `N('${stageRefs[lastSample].sheet}'!${col(PCT0 + i)}${stageRefs[lastSample].sampleRow})` };
    ts.getCell(r, 4).value = { formula: `$B$${R + 6}*N(C${r})/100*1000` };
    ts.getCell(r, 5).value = { formula: `B${r}-D${r}` };
    ts.getCell(r, 6).value = { formula: `IF(B${r}>0,E${r}/B${r}*100,"")` };
    ts.getCell(r, 7).value = { formula: `IF(B${r}>0,D${r}/B${r},"")` };
  });
  ts.getCell(E + N + 2, 1).value = `Проба для баланса: ${lastSample >= 0 ? h.stages[lastSample].name : 'не введена'}. Жёлтые ячейки — исходные данные, остальное считается формулами.`;
  ts.getCell(E + N + 2, 1).font = { italic: true, color: { argb: 'FF777777' } };
  return wb;
}
