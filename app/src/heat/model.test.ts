import { describe, expect, it } from 'vitest';
import { chargeTotals, idx, vec } from '../calc';
import { computeStages, computeTotals, newHeat, type Heat } from './model';

const base = (): Heat => ({ ...newHeat('1'), id: 'h', updatedAt: 0, deviceId: 'd' });

describe('расчёт плавки по этапам', () => {
  it('этап завалки совпадает с расчётом завалки исходной программы', () => {
    const h = base();
    h.stages[0].additions = [
      { id: 'a', name: 'Б2', kind: 'scrap', mass: 20, contamination: 2, chem: { C: 0.4, Cr: 2.8, Mn: 0.2 } },
      { id: 'b', name: '342', kind: 'scrap', mass: 8, contamination: 1, chem: { Ni: 1.5, Cr: 2.8, Mo: 0.3, Mn: 1.3 } },
    ];
    const s = computeStages(h);
    const ref = chargeTotals([
      { name: 'Б2', kind: 'scrap', method: 'remelt', mass: 20, contamination: 2, chem: vec({ C: 0.4, Cr: 2.8, Mn: 0.2 }) },
      { name: '342', kind: 'scrap', method: 'remelt', mass: 8, contamination: 1, chem: vec({ Ni: 1.5, Cr: 2.8, Mo: 0.3, Mn: 1.3 }) },
    ]);
    expect(s[0].forecast.mass).toBeCloseTo(ref.forecastMass, 9);
    expect(s[0].forecast.el[idx('Cr')]).toBeCloseTo(ref.forecastEl[idx('Cr')], 9);
    expect(s[0].addedNet).toBeCloseTo(27.52, 9);
  });

  it('следующий этап стартует от пробы, а без пробы — от прогноза', () => {
    const h = base();
    h.stages[0].additions = [{ id: 'a', name: 'x', kind: 'scrap', mass: 30, contamination: 0, chem: { Cr: 1 } }];
    let s = computeStages(h);
    expect(s[1].startFrom).toBe('forecast');
    expect(s[1].start.mass).toBeCloseTo(s[0].forecast.mass, 9);
    h.stages[0].sample = { mass: 28, chem: { Cr: 0.9 } };
    s = computeStages(h);
    expect(s[1].startFrom).toBe('sample');
    expect(s[1].start.mass).toBe(28);
    expect(s[1].start.el[idx('Cr')]).toBeCloseTo(0.252, 9);
    expect(s[0].burnPct).toBeCloseTo((2 * 100) / 30, 9);
    // ферросплав на рафинировке
    h.stages[1].additions = [{ id: 'f', name: 'ФХ010', kind: 'ferro', mass: 0.2, contamination: 0, chem: { Cr: 65 } }];
    s = computeStages(h);
    // Cr: 0.252 + 0.2·0.65·0.95
    expect(s[1].forecast.el[idx('Cr')]).toBeCloseTo(0.252 + 0.2 * 0.65 * 0.95, 9);
  });

  it('вставленный этап (вакуумирование) участвует в цепочке', () => {
    const h = base();
    h.stages.splice(2, 0, { id: 'v', kind: 'vacuum', name: 'Вакуумирование', method: 'remelt', additions: [] });
    h.stages[0].sample = { mass: 28, chem: { Cr: 1 } };
    h.stages[2].additions = [{ id: 'n', name: 'Н-1', kind: 'ferro', mass: 0.1, contamination: 0, chem: { Ni: 100 } }];
    const s = computeStages(h);
    expect(s[3].start.el[idx('Ni')]).toBeCloseTo(0.1 * 0.98, 9);
  });

  it('итоги: угар по металлу и потери элементов по ковшевой пробе', () => {
    const h = base();
    h.stages[0].additions = [{ id: 'a', name: 'x', kind: 'scrap', mass: 30, contamination: 2, chem: { Cr: 1 } }];
    h.stages[2].sample = { mass: 27, chem: { Cr: 1 } };
    h.results = { ingots: [{ id: 'i', name: '3,5 т', count: 7, weight: 24.5 }], shortPour: 0.8, gates: 0.45, pourScrap: 0.1, slagScrap: 0.3 };
    const t = computeTotals(h, computeStages(h));
    expect(t.chargedNet).toBeCloseTo(29.4, 9);
    expect(t.metalOut).toBeCloseTo(26.15, 9);
    expect(t.burn).toBeCloseTo(3.25, 9);
    expect(t.burnPct).toBeCloseTo((3.25 * 100) / 29.4, 9);
    expect(t.elLoss![idx('Cr')]).toBeCloseTo(0.294 - 0.2615, 9);
    expect(t.yieldPct).toBeCloseTo((24.5 * 100) / 29.4, 9);
  });
});
