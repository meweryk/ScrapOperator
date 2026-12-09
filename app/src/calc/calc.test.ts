import { describe, expect, it } from 'vitest';
import { balance, calcFerro, chargeTotals, DEFAULT_RECOVERY, idx, planCharge, targetChem, vec, zeros } from './index';

// Эталонные значения получены прогоном исходной программы (index.html + js/scrap.js) в браузере.

describe('план шихты (teor)', () => {
  it('совпадает с исходной программой', () => {
    const p = planCharge({
      good: 25,
      molds: [{ weight: 3.5, count: 2 }, { weight: 4.3, count: 2 }, { weight: 6.2, count: 1 }],
      perTonGood: { shortPour: 30, gates: 16, pourScrap: 3, slagScrap: 14, burn: 100 },
    });
    // исходная: [29.075, '26.575', 25, 0.75, 0.4, 0.075, 0.35, 2.5]
    expect(p.charge).toBeCloseTo(29.075, 6);
    expect(p.liquid).toBeCloseTo(26.575, 6);
    expect(p.shortPour).toBeCloseTo(0.75, 6);
    expect(p.gates).toBeCloseTo(0.4, 6);
    expect(p.pourScrap).toBeCloseTo(0.075, 6);
    expect(p.slagScrap).toBeCloseTo(0.35, 6);
    expect(p.burn).toBeCloseTo(2.5, 6);
    expect(p.moldsTotal).toBeCloseTo(21.8, 6);
    expect(p.warnings.length).toBe(1); // развес изложниц меньше годного
  });
});

describe('расчётное содержание «ниже среднего»', () => {
  it('10–11 % → 10,3 %', () => {
    expect(targetChem([10], [11])[0]).toBeCloseTo(10.3, 9);
  });
  it('только верхняя граница → как в исходной программе (= max)', () => {
    expect(targetChem([0], [0.37])[0]).toBeCloseTo(0.37, 9);
    expect(targetChem([0], [0.37], 0.7)[0]).toBeCloseTo(0.259, 9);
  });
});

describe('завалка и прогноз (addRow)', () => {
  it('совпадает с исходной программой (2 строки, переплав)', () => {
    const t = chargeTotals([
      { name: 'Б2', kind: 'scrap', method: 'remelt', mass: 20, contamination: 2, chem: vec({ C: 0.4, Cr: 2.8, Mn: 0.2 }) },
      { name: '342', kind: 'scrap', method: 'remelt', mass: 8, contamination: 1, chem: vec({ Ni: 1.5, Cr: 2.8, Mo: 0.3, Mn: 1.3 }) },
    ]);
    // исходная: sum = [28, 0.48, 27.52, C .078, Ni .119, Cr .771, Mo .024, ..., Mn .142]
    expect(t.gross).toBeCloseTo(28, 6);
    expect(t.contaminationMass).toBeCloseTo(0.48, 6);
    expect(t.net).toBeCloseTo(27.52, 6);
    expect(t.elMass[idx('Cr')]).toBeCloseTo(0.771, 3);
    expect(t.elMass[idx('Mn')]).toBeCloseTo(0.142, 3);
    // исходная: Prognoz = [25.84, C .062, Ni .117, Cr .733, Mo .023, ..., Mn .128]
    expect(t.forecastMass).toBeCloseTo(25.84, 2);
    expect(t.forecastEl[idx('C')]).toBeCloseTo(0.062, 2);
    expect(t.forecastEl[idx('Ni')]).toBeCloseTo(0.117, 2);
    expect(t.forecastEl[idx('Cr')]).toBeCloseTo(0.733, 2);
    expect(t.forecastEl[idx('Mn')]).toBeCloseTo(0.128, 2);
  });
});

describe('ферросплавы (payment)', () => {
  const K = DEFAULT_RECOVERY.remelt.ferro;
  it('один сплав: FeMo60, 30 т, Mo 0,10 → 0,46 %', () => {
    const target = zeros();
    target[idx('Mo')] = 0.46;
    const r = calcFerro({ meltMass: 30, meltPct: vec({ C: 0.3, Mo: 0.1 }), target, K, alloys: [{ lead: idx('Mo'), chem: vec({ Mo: 60 }) }] });
    expect(r.masses[0]).toBeCloseTo(0.187, 4); // исходная: 0.18700003
    expect(r.meltPct[idx('Mo')]).toBeCloseTo(0.46, 6);
  });

  it('три сплава: FeCr + FeMo + FeSi45 совпадает с исходной программой', () => {
    const target = vec({ Cr: 1.0, Mo: 0.46, Si: 0.3 });
    const r = calcFerro({
      meltMass: 30,
      meltPct: vec({ C: 0.3, Cr: 0.5, Mo: 0.1, Mn: 0.3, Si: 0.15 }),
      target,
      K,
      alloys: [
        { lead: idx('Cr'), chem: vec({ C: 7, Cr: 65, Si: 1 }) },
        { lead: idx('Mo'), chem: vec({ Mo: 60, Si: 1 }) },
        { lead: idx('Si'), chem: vec({ Si: 45 }) },
      ],
    });
    // исходная: [0.25132539, 0.18967178, 0.13800333], масса 30.519 т, C 0.341, Cr 1.000, Mo 0.460, Mn 0.295, Si 0.300
    expect(r.masses[0]).toBeCloseTo(0.251325, 4);
    expect(r.masses[1]).toBeCloseTo(0.189672, 4);
    expect(r.masses[2]).toBeCloseTo(0.138003, 4);
    expect(r.meltMass).toBeCloseTo(30.519, 3);
    expect(r.meltPct[idx('C')]).toBeCloseTo(0.341, 3);
    expect(r.meltPct[idx('Cr')]).toBeCloseTo(1.0, 3);
    expect(r.meltPct[idx('Mn')]).toBeCloseTo(0.295, 3);
    expect(r.meltPct[idx('Si')]).toBeCloseTo(0.3, 3);
  });

  it('элемент уже выше расчётного → добавка 0 и предупреждение', () => {
    const target = vec({ Mo: 0.46 });
    const r = calcFerro({ meltMass: 30, meltPct: vec({ Mo: 0.8 }), target, K, alloys: [{ lead: idx('Mo'), chem: vec({ Mo: 60 }), name: 'FeMo60' }] });
    expect(r.masses[0]).toBe(0);
    expect(r.warnings.length).toBe(1);
  });

  it('точный прирост массы (full) достигает цели', () => {
    const target = vec({ Si: 0.3 });
    const r = calcFerro({ meltMass: 30, meltPct: vec({ Si: 0.1 }), target, K, massGain: 'full', iterations: 20, alloys: [{ lead: idx('Si'), chem: vec({ Si: 45 }) }] });
    expect(r.meltPct[idx('Si')]).toBeCloseTo(0.3, 6);
  });
});

describe('баланс по полупродукту (addItog)', () => {
  it('угар и разбаланс', () => {
    const b = balance({ chargeNet: 27.52, forecastMass: 25.84, forecastEl: vec({ Cr: 0.733 }), factMass: 25.5, factPct: vec({ Cr: 2.8 }) });
    expect(b.burnPct).toBeCloseTo(((27.52 - 25.5) * 100) / 27.52, 9);
    expect(b.massDelta).toBeCloseTo(0.34, 9);
    expect(b.elDelta[idx('Cr')]).toBeCloseTo(0.733 - 0.714, 9);
  });
});
