import { computeStock } from '../stock/stock';
import { ELEMENTS, type Element } from '../calc';
import { db, type Chem, type FerroAlloy, type Process, type ScrapType, type SyncFields } from '../db/db';
import { alive, save } from '../db/repo';
import { computeStages, computeTotals, type Heat } from '../heat/model';
import type { Table } from 'dexie';

export const TABLES = ['scrap', 'ferro', 'processes', 'heats', 'settings', 'photos', 'batches', 'writeoffs', 'suppliers'] as const;

/** Полная резервная копия базы устройства (для переноса на другое устройство). */
export async function backupJson(): Promise<string> {
  const data: Record<string, unknown[]> = {};
  for (const t of TABLES) data[t] = await (db[t] as Table<SyncFields, string>).toArray();
  return JSON.stringify({ app: 'scrapoperator', version: 1, exportedAt: new Date().toISOString(), data });
}

/** Восстановление: записи сливаются по id, более свежая (updatedAt) побеждает. */
export async function restoreJson(text: string): Promise<{ added: number; updated: number; skipped: number }> {
  const j = JSON.parse(text);
  if (j?.app !== 'scrapoperator' || !j.data) throw new Error('Это не резервная копия ScrapOperator.');
  let added = 0, updated = 0, skipped = 0;
  await db.transaction('rw', TABLES.map((t) => db[t]), async () => {
    for (const t of TABLES) {
      const table = db[t] as Table<SyncFields, string>;
      for (const rec of (j.data[t] ?? []) as SyncFields[]) {
        if (!rec?.id) continue;
        const cur = await table.get(rec.id);
        if (!cur) {
          await table.put(rec);
          added++;
        } else if ((rec.updatedAt ?? 0) > (cur.updatedAt ?? 0)) {
          await table.put(rec);
          updated++;
        } else skipped++;
      }
    }
  });
  return { added, updated, skipped };
}

const chemCells = (c: Chem) => ELEMENTS.map((e) => c[e] ?? null);
const readChem = (row: (string | number | null)[], start: number): Chem => {
  const c: Chem = {};
  ELEMENTS.forEach((e, i) => {
    const v = Number(String(row[start + i] ?? '').replace(',', '.'));
    if (isFinite(v) && v > 0) c[e as Element] = v;
  });
  return c;
};

/** Журнал плавок и справочники в одной книге Excel. */
export async function catalogWorkbook(procLabel: (id: string) => string) {
  const { Workbook } = await import('exceljs');
  const wb = new Workbook();
  wb.creator = 'ScrapOperator';
  const bold = { bold: true };
  const heats = alive(await db.heats.toArray()).sort((a, b) => (a.date + a.number).localeCompare(b.date + b.number));
  const hs = wb.addWorksheet('Плавки');
  hs.addRow(['Номер', 'Плав. карта', 'Дата', 'Начало', 'Конец', 'Марка', 'Печь', 'Процесс', 'Загружено брутто, т', 'Загружено нетто, т', 'Металл с плавки, т', 'Годное, т', 'Слитков', 'Угар, т', 'Угар, %', 'Выход годного, %', 'Внёс']).font = bold;
  heats.forEach((h: Heat) => {
    const t = computeTotals(h, computeStages(h));
    hs.addRow([h.number, h.meltCard, h.date, h.startTime, h.endTime, h.grade, h.furnace ?? '', procLabel(h.method), t.chargedGross, t.chargedNet, t.metalOut || null, t.good || null, t.ingotCount || null, t.metalOut ? t.burn : null, t.metalOut ? t.burnPct : null, t.yieldPct || null, h.author ?? '']);
  });
  const ss = wb.addWorksheet('Скрап');
  ss.addRow(['Обозначение', 'Раздел', 'Группа', ...ELEMENTS, 'Примечание', 'Свой']).font = bold;
  alive(await db.scrap.toArray()).forEach((s) => ss.addRow([s.code, s.section, s.group ?? '', ...chemCells(s.chem), s.note ?? '', s.custom ? 'да' : '']));
  const fs = wb.addWorksheet('Ферросплавы');
  fs.addRow(['Марка', 'Название', 'Ведущий', ...ELEMENTS, 'Примечание']).font = bold;
  alive(await db.ferro.toArray()).forEach((f) => fs.addRow([f.grade, f.name, f.lead, ...chemCells(f.chem), f.note ?? '']));
  const rs = wb.addWorksheet('Усвоение');
  rs.addRow(['Процесс', 'Материал', ...ELEMENTS]).font = bold;
  alive(await db.processes.toArray()).forEach((p) => {
    rs.addRow([p.name, 'шихта', ...p.scrap]);
    rs.addRow([p.name, 'ферро', ...p.ferro]);
  });
  const stock = computeStock(await db.batches.toArray(), await db.heats.toArray(), await db.writeoffs.toArray());
  const items = [...stock.values()].sort((a, b) => a.batch.name.localeCompare(b.batch.name) || a.batch.date.localeCompare(b.batch.date));
  const ws = wb.addWorksheet('Склад');
  ws.addRow(['Материал', 'Вид', '№ партии', 'Поставщик', 'Дата прихода', 'Документ', 'Принято, т', 'Израсходовано, т', 'Списано, т', 'Остаток, т', 'Засор, %', 'Цена за т', ...ELEMENTS, 'Примечание']).font = bold;
  items.forEach((s, i) => {
    const b = s.batch;
    const r = ws.addRow([b.name, b.kind === 'ferro' ? 'ферро' : 'скрап', b.batch, b.supplier ?? '', b.date, b.doc ?? '', s.received, s.consumed, s.writtenOff, null, b.contamination ?? null, b.price ?? null, ...chemCells(b.chem), b.note ?? '']);
    const n = i + 2;
    r.getCell(10).value = { formula: `G${n}-H${n}-I${n}`, result: s.remaining };
  });
  const ms = wb.addWorksheet('Движение');
  ms.addRow(['Дата', 'Операция', 'Материал', '№ партии', 'Масса, т', 'Основание']).font = bold;
  const moves: (string | number)[][] = [];
  for (const s of items) {
    const b = s.batch;
    moves.push([b.date, 'Приход', b.name, b.batch, s.received, [b.supplier, b.doc].filter(Boolean).join(' · ')]);
    s.uses.forEach((u) => moves.push([u.date, 'Расход', b.name, b.batch, -u.mass, `плавка № ${u.heatNumber}, ${u.stage}`]));
    s.writeoffs.forEach((w) => moves.push([w.date, 'Списание', b.name, b.batch, -w.mass, w.reason]));
  }
  moves.sort((a, b) => String(a[0]).localeCompare(String(b[0]))).forEach((m) => ms.addRow(m));
  [hs, ss, fs, rs, ws, ms].forEach((w) => (w.views = [{ state: 'frozen', xSplit: 1, ySplit: 1 }]));
  return wb;
}

/** Загрузка справочников из Excel (листы «Скрап», «Ферросплавы», «Усвоение» в том же формате, что выгрузка). */
export async function importCatalog(buf: ArrayBuffer): Promise<string> {
  const { Workbook } = await import('exceljs');
  const wb = new Workbook();
  await wb.xlsx.load(buf);
  const rows = (name: string) => {
    const ws = wb.getWorksheet(name);
    if (!ws) return [];
    const out: (string | number | null)[][] = [];
    ws.eachRow((r, i) => {
      if (i === 1) return;
      const vals = (r.values as unknown[]).slice(1).map((v) => (v && typeof v === 'object' && 'result' in (v as object) ? (v as { result: unknown }).result : v)) as (string | number | null)[];
      out.push(vals);
    });
    return out;
  };
  const report: string[] = [];
  const scrap = alive(await db.scrap.toArray());
  let n = 0;
  for (const r of rows('Скрап')) {
    const code = String(r[0] ?? '').trim();
    if (!code) continue;
    const ex = scrap.find((s) => s.code === code && s.section === String(r[1] ?? ''));
    await save(db.scrap, { ...(ex ?? { custom: true }), code, section: String(r[1] ?? 'СВОИ ВИДЫ СКРАПА'), group: String(r[2] ?? '') || undefined, chem: readChem(r, 3), note: String(r[3 + ELEMENTS.length] ?? '') || undefined } as ScrapType);
    n++;
  }
  if (n) report.push(`скрап: ${n}`);
  const ferro = alive(await db.ferro.toArray());
  n = 0;
  for (const r of rows('Ферросплавы')) {
    const grade = String(r[0] ?? '').trim();
    const lead = String(r[2] ?? '').trim() as Element;
    if (!grade || !ELEMENTS.includes(lead)) continue;
    const ex = ferro.find((f) => f.grade === grade);
    await save(db.ferro, { ...(ex ?? {}), grade, name: String(r[1] ?? ''), lead, chem: readChem(r, 3), note: String(r[3 + ELEMENTS.length] ?? '') || undefined } as FerroAlloy);
    n++;
  }
  if (n) report.push(`ферросплавы: ${n}`);
  const procs = alive(await db.processes.toArray());
  const byName = new Map<string, Partial<Process>>();
  for (const r of rows('Усвоение')) {
    const name = String(r[0] ?? '').trim();
    const kind = String(r[1] ?? '').startsWith('ферро') ? 'ferro' : 'scrap';
    if (!name) continue;
    const p = byName.get(name) ?? { ...(procs.find((x) => x.name === name) ?? { name }) };
    p[kind] = ELEMENTS.map((_, i) => Number(r[2 + i]) || 0);
    byName.set(name, p);
  }
  for (const p of byName.values()) {
    if (!p.scrap || !p.ferro) {
      const base = procs.find((x) => x.name === p.name);
      p.scrap ??= base?.scrap;
      p.ferro ??= base?.ferro;
    }
    if (p.scrap && p.ferro) await save(db.processes, p as Process);
  }
  if (byName.size) report.push(`процессы усвоения: ${byName.size}`);
  return report.length ? `Загружено — ${report.join(', ')}.` : 'В файле не найдено листов «Скрап», «Ферросплавы» или «Усвоение».';
}
