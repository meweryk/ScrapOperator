import { describe, expect, it } from 'vitest';
import { DEFAULT_RECOVERY } from '../calc';
import { computeStages, computeTotals, newHeat, type Heat } from '../heat/model';
import { heatWorkbook } from './heatExcel';

export function sampleHeat(): Heat {
  const h: Heat = { ...newHeat('17'), id: 'h', updatedAt: 0, deviceId: 'd', meltCard: 'К-117', grade: '40ХН2МА' };
  h.min = { C: 0.37, Cr: 0.6, Ni: 1.25, Mo: 0.15, Si: 0.17, Mn: 0.5 };
  h.max = { C: 0.44, Cr: 0.9, Ni: 1.65, Mo: 0.25, Si: 0.37, Mn: 0.8 };
  h.plan.good = 25;
  h.stages.splice(2, 0, { id: 'v', kind: 'vacuum', name: 'Вакуумирование', method: 'induction', additions: [] });
  h.stages[0].additions = [
    { id: 'a', name: 'Б5', kind: 'scrap', mass: 18, contamination: 2, chem: { Ni: 3.1, Cr: 1, C: 0.3 } },
    { id: 'b', name: 'Б8', kind: 'scrap', mass: 9, contamination: 1, chem: { Ni: 1, Cr: 0.8, Mo: 0.15 } },
  ];
  h.stages[0].sample = { mass: 25.6, chem: { C: 0.25, Ni: 2.4, Cr: 0.9, Mo: 0.05, Mn: 0.2 } };
  h.stages[1].additions = [
    { id: 'f', name: 'ФМо60', kind: 'ferro', mass: 0.05, contamination: 0, chem: { Mo: 60, Si: 1 } },
    { id: 'g', name: 'ФС45', kind: 'ferro', mass: 0.1, contamination: 0, chem: { Si: 45 } },
  ];
  // рафинировка без пробы → вакуумирование стартует от прогноза
  h.stages[2].additions = [{ id: 'n', name: 'ФМн78', kind: 'ferro', mass: 0.12, contamination: 0, chem: { Mn: 78, C: 7 } }];
  h.stages[3].sample = { mass: 25.9, chem: { C: 0.4, Ni: 2.3, Cr: 0.88, Mo: 0.17, Si: 0.22, Mn: 0.55 } };
  h.results = { ingots: [{ id: 'i', name: '3,5 т', count: 6, weight: 21.3 }], shortPour: 0.9, gates: 0.42, pourScrap: 0.08, slagScrap: 0.35 };
  return h;
}

describe('Excel по плавке', () => {
  it('создаёт книгу с листами паспорта, этапов и итогов', async () => {
    const h = sampleHeat();
    const wb = await heatWorkbook(h, DEFAULT_RECOVERY, (id) => id);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Паспорт', '1 Завалка и расплавление', '2 Рафинировка', '3 Вакуумирование', '4 Разливка', 'Итоги']);
    if (process.env.XLSX_OUT) {
      await wb.xlsx.writeFile(process.env.XLSX_OUT);
      const s = computeStages(h);
      const t = computeTotals(h, s);
      const fs = await import('node:fs');
      fs.writeFileSync(process.env.XLSX_OUT + '.json', JSON.stringify({ forecast: s.map((x) => [x.forecast.mass, ...x.forecast.el]), totals: t }));
    }
  });
});
