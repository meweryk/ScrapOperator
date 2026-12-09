import Dexie, { type Table } from 'dexie';
import type { Element } from '../calc';

/**
 * Каждая запись готова к будущей синхронизации между устройствами:
 * постоянный id (uuid), время изменения, устройство-автор и мягкое удаление.
 */
export interface SyncFields {
  id: string;
  updatedAt: number;
  deviceId: string;
  /** Ник пользователя, который внёс или изменил запись */
  author?: string;
  deleted?: 0 | 1;
}

export type Chem = Partial<Record<Element, number>>;

export interface ScrapType extends SyncFields {
  code: string;
  section: string;
  group?: string;
  chem: Chem;
  note?: string;
  custom?: boolean;
}

export interface FerroAlloy extends SyncFields {
  name: string;
  grade: string;
  lead: Element;
  chem: Chem;
  note?: string;
}

export interface Setting extends SyncFields {
  value: unknown;
}

class ScrapDB extends Dexie {
  scrap!: Table<ScrapType, string>;
  ferro!: Table<FerroAlloy, string>;
  settings!: Table<Setting, string>;
  constructor() {
    super('scrapoperator');
    this.version(1).stores({
      scrap: 'id, code, section, updatedAt, deleted',
      ferro: 'id, grade, lead, updatedAt, deleted',
      settings: 'id, updatedAt',
    });
  }
}

export const db = new ScrapDB();
