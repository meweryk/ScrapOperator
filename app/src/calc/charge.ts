import { N_EL, sum, zeros, type ElVec } from './elements';
import { DEFAULT_RECOVERY, FE_RECOVERY_DEFAULT, type MaterialKind, type Method } from './recovery';

/** Строка завалки (исходная функция addRow). */
export interface ChargeItem {
  name: string;
  batch?: string;
  kind: MaterialKind;
  method: Method;
  /** Масса брутто, т */
  mass: number;
  /** Засорённость, % */
  contamination: number;
  /** Химсостав, % */
  chem: ElVec;
}

export interface ChargeRow {
  /** Масса засора, т */
  contaminationMass: number;
  /** Масса без засора (нетто), т */
  net: number;
  /** Масса элементов, т */
  elMass: ElVec;
  /** Прогноз: вклад в массу расплава с учётом усвоения, т */
  forecastMass: number;
  /** Прогноз: масса элементов в расплаве с учётом усвоения, т */
  forecastEl: ElVec;
}

export type RecoveryTable = Record<Method, Record<MaterialKind, ElVec>>;

/** Коэффициенты процесса; неизвестный процесс — как «переплав отходов». */
export const recoveryFor = (rec: RecoveryTable, m: Method, k: MaterialKind): ElVec => (rec[m] ?? rec.remelt ?? DEFAULT_RECOVERY.remelt)[k];

export function chargeRow(it: ChargeItem, rec: RecoveryTable = DEFAULT_RECOVERY, feRecovery = FE_RECOVERY_DEFAULT): ChargeRow {
  const net = (it.mass * (100 - it.contamination)) / 100;
  const contaminationMass = (it.mass * it.contamination) / 100;
  const elMass = it.chem.map((p) => (net * p) / 100);
  const K = recoveryFor(rec, it.method, it.kind);
  const fe = 100 - sum(it.chem); // прогнозируемый процент железа
  const forecastEl = elMass.map((m, i) => m * K[i]);
  const forecastMass = (net * fe * feRecovery) / 100 + sum(forecastEl);
  return { contaminationMass, net, elMass, forecastMass, forecastEl };
}

export interface ChargeTotals {
  gross: number;
  contaminationMass: number;
  net: number;
  elMass: ElVec;
  /** Содержание элементов в завалке, % от массы нетто */
  pct: ElVec;
  forecastMass: number;
  forecastEl: ElVec;
  /** Прогноз содержания в расплаве, % */
  forecastPct: ElVec;
  rows: ChargeRow[];
}

export function chargeTotals(items: ChargeItem[], rec: RecoveryTable = DEFAULT_RECOVERY, feRecovery = FE_RECOVERY_DEFAULT): ChargeTotals {
  const rows = items.map((it) => chargeRow(it, rec, feRecovery));
  const elMass = zeros();
  const forecastEl = zeros();
  let gross = 0, contaminationMass = 0, net = 0, forecastMass = 0;
  items.forEach((it, j) => {
    const r = rows[j];
    gross += it.mass;
    contaminationMass += r.contaminationMass;
    net += r.net;
    forecastMass += r.forecastMass;
    for (let i = 0; i < N_EL; i++) {
      elMass[i] += r.elMass[i];
      forecastEl[i] += r.forecastEl[i];
    }
  });
  const pct = elMass.map((m) => (net > 0 ? (100 * m) / net : 0));
  const forecastPct = forecastEl.map((m) => (forecastMass > 0 ? (100 * m) / forecastMass : 0));
  return { gross, contaminationMass, net, elMass, pct, forecastMass, forecastEl, forecastPct, rows };
}
