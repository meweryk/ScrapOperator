import { db, type SyncFields } from './db';
import type { Table } from 'dexie';
import scrapSeed from '../data/scrap.json';
import { FERRO_SEED } from '../data/ferroalloys';
import { typicalCP } from '../data/scrapTypical';
import { SCRAP_A, scrapARows } from '../data/scrapA';
import { DEFAULT_RECOVERY, METHOD_LABEL, type PresetMethod } from '../calc/recovery';

const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));

export function deviceId(): string {
  let id = localStorage.getItem('so-device');
  if (!id) {
    id = uuid();
    localStorage.setItem('so-device', id);
  }
  return id;
}

/** Текущий пользователь (локальный профиль). Настоящие аккаунты появятся вместе с сервером синхронизации. */
export const currentUser = () => localStorage.getItem('so-user') ?? '';
export const setCurrentUser = (nick: string) => localStorage.setItem('so-user', nick.trim());

/** Слой репозитория: всё чтение и запись идут через него, сюда позже встанет синхронизация. */
export async function save<T extends SyncFields>(table: Table<T, string>, rec: Omit<T, keyof SyncFields> & Partial<SyncFields>): Promise<T> {
  const full = { ...rec, id: rec.id ?? uuid(), updatedAt: Date.now(), deviceId: deviceId(), author: currentUser(), deleted: 0 } as T;
  await table.put(full);
  return full;
}

export async function remove<T extends SyncFields>(table: Table<T, string>, id: string) {
  await table.update(id, { deleted: 1, updatedAt: Date.now(), deviceId: deviceId(), author: currentUser() } as never);
}

export const alive = <T extends SyncFields>(rows: T[]) => rows.filter((r) => !r.deleted);

export async function getSetting<V>(key: string, def: V): Promise<V> {
  const s = await db.settings.get(key);
  return s ? (s.value as V) : def;
}

export async function setSetting(key: string, value: unknown) {
  await db.settings.put({ id: key, value, updatedAt: Date.now(), deviceId: deviceId(), author: currentUser() });
}

/** Первичное заполнение справочников из таблиц исходной программы. */
export async function seed() {
  const dev = deviceId();
  const now = Date.now();
  if ((await db.processes.count()) === 0) {
    // перенос коэффициентов, отредактированных в версии этапа 1
    const old = (await db.settings.get('recovery'))?.value as typeof DEFAULT_RECOVERY | undefined;
    await db.processes.bulkPut(
      (Object.keys(METHOD_LABEL) as PresetMethod[]).map((m, i) => ({
        id: m,
        name: METHOD_LABEL[m],
        scrap: (old?.[m] ?? DEFAULT_RECOVERY[m]).scrap.slice(),
        ferro: (old?.[m] ?? DEFAULT_RECOVERY[m]).ferro.slice(),
        builtin: true,
        order: i,
        updatedAt: now,
        deviceId: dev,
        deleted: 0 as const,
      })),
    );
  }
  await db.transaction('rw', db.scrap, db.ferro, async () => {
    if ((await db.scrap.count()) === 0) {
      await db.scrap.bulkPut(
        (scrapSeed as unknown as { code: string; section: string; group: string | null; chem: Record<string, number>; note?: string }[]).map((r, i) => ({
          id: `seed-scrap-${i}`,
          code: r.code,
          section: r.section,
          group: r.group ?? undefined,
          chem: { ...typicalCP(r.section, r.group), ...Object.fromEntries(Object.entries(r.chem).filter(([k]) => k !== 'Fe')) },
          note: r.note,
          updatedAt: now,
          deviceId: dev,
          deleted: 0,
        })),
      );
    }
    if ((await db.ferro.count()) === 0) {
      await db.ferro.bulkPut(FERRO_SEED.map((f, i) => ({ ...f, id: `seed-ferro-${i}`, updatedAt: now, deviceId: dev, deleted: 0 })));
    }
  });
  await migrate(dev, now);
  if (navigator.storage?.persist) {
    try {
      await navigator.storage.persist();
    } catch {
      /* браузер может отказать — данные всё равно хранятся */
    }
  }
}

/** Обновления справочников для уже заполненных баз. */
async function migrate(dev: string, now: number) {
  if (!(await db.settings.get('migr-scrap-cp-1'))) {
    const rows = await db.scrap.where('id').startsWith('seed-scrap-').toArray();
    await db.scrap.bulkPut(rows.filter((r) => r.chem.C === undefined).map((r) => ({ ...r, chem: { ...typicalCP(r.section, r.group), ...r.chem }, updatedAt: now })));
    await db.settings.put({ id: 'migr-scrap-cp-1', value: true, updatedAt: now, deviceId: dev });
  }
  if (!(await db.settings.get('migr-scrap-a-1'))) {
    const have = new Set((await db.scrap.toArray()).map((r) => r.id));
    await db.scrap.bulkPut(scrapARows(now, dev).filter((r) => !have.has(r.id)));
    await db.settings.put({ id: 'migr-scrap-a-1', value: true, updatedAt: now, deviceId: dev });
  }
  if (!(await db.settings.get('migr-scrap-a-2'))) {
    // группа А: подгруппы для аккордеона, наименование вида — в примечание
    for (const a of SCRAP_A) {
      const cur = await db.scrap.get(`seed-scrap-a-${a.code}`);
      if (cur) await db.scrap.put({ ...cur, group: a.group, note: a.note, updatedAt: now, deviceId: dev });
    }
    await db.settings.put({ id: 'migr-scrap-a-2', value: true, updatedAt: now, deviceId: dev });
  }
  if (!(await db.settings.get('migr-fs55-1'))) {
    const has = (await db.ferro.toArray()).some((f) => f.grade === 'ФС55');
    const seed = FERRO_SEED.find((f) => f.grade === 'ФС55');
    if (!has && seed) await db.ferro.put({ ...seed, id: 'seed-ferro-fs55', updatedAt: now, deviceId: dev, deleted: 0 });
    await db.settings.put({ id: 'migr-fs55-1', value: true, updatedAt: now, deviceId: dev });
  }
}
