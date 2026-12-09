import { describe, expect, it } from 'vitest';
import { computeStock, fifo } from './stock';
import { newHeat, type Heat } from '../heat/model';
import type { Batch, WriteOff } from '../db/db';

const sf = { updatedAt: 0, deviceId: 'd' };
const b = (id: string, date: string, mass: number): Batch => ({ ...sf, id, kind: 'ferro', refId: 'fs45', name: 'ФС45', batch: id, date, mass, chem: { Si: 44.2 } });

describe('склад', () => {
  it('остаток = приход − расход в плавках − списания; удалённые плавки не считаются', () => {
    const h1: Heat = { ...newHeat('1'), id: 'h1', ...sf };
    h1.stages[1].additions = [{ id: 'a', name: 'ФС45', kind: 'ferro', mass: 0.12, contamination: 0, chem: { Si: 44.2 }, batchId: 'p1' }];
    const h2: Heat = { ...newHeat('2'), id: 'h2', ...sf, deleted: 1 };
    h2.stages[1].additions = [{ id: 'b', name: 'ФС45', kind: 'ferro', mass: 5, contamination: 0, chem: {}, batchId: 'p1' }];
    const w: WriteOff = { ...sf, id: 'w', batchId: 'p1', date: '2026-12-01', mass: 0.03, reason: 'инвентаризация' };
    const s = computeStock([b('p1', '2026-11-01', 1)], [h1, h2], [w]).get('p1')!;
    expect(s.consumed).toBeCloseTo(0.12, 9);
    expect(s.writtenOff).toBeCloseTo(0.03, 9);
    expect(s.remaining).toBeCloseTo(0.85, 9);
    expect(s.uses).toHaveLength(1);
  });
  it('FIFO: старые партии с остатком первыми, пустые пропускаются', () => {
    const st = computeStock([b('new', '2026-12-05', 1), b('old', '2026-11-01', 1), b('empty', '2026-10-01', 0)], [], []);
    expect(fifo(st, 'fs45').map((x) => x.batch.id)).toEqual(['old', 'new']);
  });
});
