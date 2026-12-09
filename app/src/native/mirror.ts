import type { Table } from 'dexie';
import { db, type SyncFields } from '../db/db';
import { backupJson, restoreJson, TABLES } from '../io/backup';
import { isNative } from './platform';
import { del, list, readText, rename, storageLabel, writeBase64, writeText } from './files';

/**
 * Зеркало базы в файлах телефона (только в Android-приложении).
 * Вся база пишется в «Документы/ScrapOperator/scrapoperator-db.json» через 2 с после каждого изменения,
 * раз в день — копия в backups/, фото — отдельными JPEG в photos/.
 * При запуске файл читается и сливается с базой (более свежая запись побеждает),
 * поэтому после переустановки или очистки данных приложения всё восстанавливается из файла.
 */
const MAIN = 'scrapoperator-db.json';
const KEEP_DAYS = 14;

export interface MirrorState { enabled: boolean; place: string; lastSaved?: number; error?: string; restored?: number }
let state: MirrorState = { enabled: false, place: '' };
const subs = new Set<(s: MirrorState) => void>();
const set = (p: Partial<MirrorState>) => { state = { ...state, ...p }; subs.forEach((f) => f(state)); };
export const mirrorState = () => state;
export const onMirror = (f: (s: MirrorState) => void) => { subs.add(f); return () => { subs.delete(f); }; };

let timer: number | undefined;
let saving: Promise<void> | null = null;
let again = false;

export function scheduleSave(delay = 2000) {
  if (!state.enabled) return;
  clearTimeout(timer);
  timer = window.setTimeout(flush, delay);
}

export async function flush() {
  clearTimeout(timer);
  if (saving) { again = true; return saving; }
  saving = (async () => {
    try {
      const json = await backupJson();
      await writeText('scrapoperator-db.tmp', json);
      await del(MAIN);
      await rename('scrapoperator-db.tmp', MAIN);
      const day = new Date().toISOString().slice(0, 10);
      await writeText(`backups/scrapoperator-${day}.json`, json);
      const old = (await list('backups')).filter((n) => n.endsWith('.json')).sort();
      for (const n of old.slice(0, Math.max(0, old.length - KEEP_DAYS))) await del(`backups/${n}`);
      await exportPhotos();
      set({ lastSaved: Date.now(), error: undefined });
    } catch (e) {
      set({ error: String((e as Error)?.message ?? e) });
    }
  })();
  await saving;
  saving = null;
  if (again) { again = false; scheduleSave(500); }
}

async function exportPhotos() {
  const have = new Set(await list('photos'));
  const photos = (await db.photos.toArray()).filter((p) => !p.deleted);
  if (!photos.length) return;
  const heats = new Map((await db.heats.toArray()).map((h) => [h.id, h.number]));
  for (const p of photos) {
    const name = `плавка_${String(heats.get(p.heatId) ?? 'без_номера').replace(/[\\/:*?"<>|\s]+/g, '_')}_${p.id.slice(0, 8)}.jpg`;
    if (have.has(name)) continue;
    const b64 = p.image.split(',')[1];
    if (b64) await writeBase64(`photos/${name}`, b64);
  }
}

export async function startMirror() {
  if (!isNative) return;
  try {
    const text = await readText(MAIN);
    if (text) {
      const r = await restoreJson(text);
      set({ restored: r.added + r.updated });
    }
  } catch (e) {
    set({ error: `Чтение файла базы: ${(e as Error)?.message ?? e}` });
  }
  set({ enabled: true, place: storageLabel() });
  for (const t of TABLES) {
    const table = db[t] as Table<SyncFields, string>;
    const hook = () => { scheduleSave(); };
    table.hook('creating', hook);
    table.hook('updating', hook);
    table.hook('deleting', hook);
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  scheduleSave(500);
}
