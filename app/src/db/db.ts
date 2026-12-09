import Dexie, { type Table } from 'dexie';
import type { Element } from '../calc';
import type { Heat } from '../heat/model';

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

/** Процесс выплавки: набор коэффициентов усвоения из шихты и из ферросплавов. */
export interface Process extends SyncFields {
  name: string;
  scrap: number[];
  ferro: number[];
  builtin?: boolean;
  note?: string;
  order?: number;
}

/** Фото или скриншот плавильной карты, химанализа и т. п. Хранится на устройстве. */
export interface Photo extends SyncFields {
  heatId: string;
  stageId?: string;
  caption: string;
  /** Сжатое изображение (JPEG, data URL) */
  image: string;
  thumb: string;
  width: number;
  height: number;
  takenAt: number;
}

export interface Setting extends SyncFields {
  value: unknown;
}

class ScrapDB extends Dexie {
  scrap!: Table<ScrapType, string>;
  ferro!: Table<FerroAlloy, string>;
  settings!: Table<Setting, string>;
  heats!: Table<Heat, string>;
  processes!: Table<Process, string>;
  photos!: Table<Photo, string>;
  constructor() {
    super('scrapoperator');
    this.version(1).stores({
      scrap: 'id, code, section, updatedAt, deleted',
      ferro: 'id, grade, lead, updatedAt, deleted',
      settings: 'id, updatedAt',
    });
    this.version(2).stores({
      heats: 'id, number, date, grade, updatedAt, deleted',
    });
    this.version(3).stores({
      processes: 'id, name, updatedAt, deleted',
    });
    this.version(4).stores({
      photos: 'id, heatId, stageId, updatedAt, deleted',
    });
  }
}

export const db = new ScrapDB();
