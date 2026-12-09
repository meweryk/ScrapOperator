import { type ElVec } from './elements';

/** Баланс по взвешенному полупродукту (исходная функция addItog). */
export interface BalanceInput {
  /** Масса завалки нетто (без засора), т */
  chargeNet: number;
  /** Прогноз массы расплава, т */
  forecastMass: number;
  /** Прогноз массы элементов, т */
  forecastEl: ElVec;
  /** Фактическая масса полупродукта, т */
  factMass: number;
  /** Фактический химсостав, % */
  factPct: ElVec;
}

export interface Balance {
  /** Угар, % от завалки нетто */
  burnPct: number;
  /** Прогноз − факт по массе металла, т (>0 — сверхугар, <0 — экономия) */
  massDelta: number;
  /** Прогноз − факт по массе элементов, т (>0 — разбаланс/потери, <0 — экономия) */
  elDelta: ElVec;
  factEl: ElVec;
}

export function balance(b: BalanceInput): Balance {
  const factEl = b.factPct.map((p) => (b.factMass * p) / 100);
  return {
    burnPct: b.chargeNet > 0 ? ((b.chargeNet - b.factMass) * 100) / b.chargeNet : 0,
    massDelta: b.forecastMass - b.factMass,
    elDelta: b.forecastEl.map((m, i) => m - factEl[i]),
    factEl,
  };
}
