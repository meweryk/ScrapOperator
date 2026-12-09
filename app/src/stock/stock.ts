import type { Batch, WriteOff } from '../db/db';
import type { Heat } from '../heat/model';

export interface Consumption {
  heatId: string;
  heatNumber: string;
  date: string;
  stage: string;
  mass: number;
}

export interface BatchStock {
  batch: Batch;
  received: number;
  consumed: number;
  writtenOff: number;
  remaining: number;
  uses: Consumption[];
  writeoffs: WriteOff[];
}

/**
 * Остатки по партиям: приход − расход в плавках (добавки, привязанные к партии) − списания.
 * Расход считается из плавок, поэтому правка или удаление добавки сразу меняет остаток.
 */
export function computeStock(batches: Batch[], heats: Heat[], writeoffs: WriteOff[]): Map<string, BatchStock> {
  const m = new Map<string, BatchStock>();
  for (const b of batches) {
    if (b.deleted) continue;
    m.set(b.id, { batch: b, received: b.mass, consumed: 0, writtenOff: 0, remaining: b.mass, uses: [], writeoffs: [] });
  }
  for (const h of heats) {
    if (h.deleted) continue;
    for (const st of h.stages)
      for (const a of st.additions) {
        const s = a.batchId ? m.get(a.batchId) : undefined;
        if (!s) continue;
        s.consumed += a.mass;
        s.uses.push({ heatId: h.id, heatNumber: h.number, date: h.date, stage: st.name, mass: a.mass });
      }
  }
  for (const w of writeoffs) {
    if (w.deleted) continue;
    const s = m.get(w.batchId);
    if (!s) continue;
    s.writtenOff += w.mass;
    s.writeoffs.push(w);
  }
  for (const s of m.values()) s.remaining = s.received - s.consumed - s.writtenOff;
  return m;
}

/** Партии с остатком по ссылке на справочник, старые первыми (FIFO). */
export function fifo(stock: Map<string, BatchStock>, refId: string): BatchStock[] {
  return [...stock.values()].filter((s) => s.batch.refId === refId && s.remaining > 1e-6).sort((a, b) => a.batch.date.localeCompare(b.batch.date));
}
