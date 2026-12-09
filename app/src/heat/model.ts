import { chargeRow, ELEMENTS, N_EL, sum, zeros, type ChargeRow, type ElVec, type MaterialKind, type Method, type RecoveryTable } from '../calc';
import { DEFAULT_RECOVERY, FE_RECOVERY_DEFAULT } from '../calc/recovery';
import type { Chem, SyncFields } from '../db/db';

export type StageKind = 'melt' | 'refine' | 'converter' | 'vacuum' | 'custom' | 'pour';

export const STAGE_LABEL: Record<StageKind, string> = {
  melt: 'Завалка и расплавление',
  refine: 'Рафинировка',
  converter: 'Конвертер',
  vacuum: 'Вакуумирование',
  custom: 'Свой этап',
  pour: 'Разливка',
};

/** Добавка на этапе: металлоотходы или ферросплав. */
export interface Addition {
  id: string;
  name: string;
  batch?: string;
  kind: MaterialKind;
  /** Масса брутто, т */
  mass: number;
  /** Засор, % */
  contamination: number;
  chem: Chem;
  /** Откуда взят состав: справочник скрапа, ферросплавов или вручную */
  source?: 'scrap' | 'ferro' | 'manual' | 'stock';
  refId?: string;
  /** Партия со склада (списывается автоматически) */
  batchId?: string;
}

export interface Sample {
  /** Масса металла (взвешенного / оценённого), т */
  mass: number;
  chem: Chem;
  time?: string;
}

export interface Stage {
  id: string;
  kind: StageKind;
  name: string;
  method: Method;
  additions: Addition[];
  sample?: Sample;
  note?: string;
}

export interface Ingot {
  id: string;
  name: string;
  count: number;
  /** Общая масса, т */
  weight: number;
}

export interface HeatResults {
  ingots: Ingot[];
  shortPour: number; // недоливы, т
  gates: number; // литники, т
  pourScrap: number; // скрап разливки, т
  slagScrap: number; // скрап из шлака, т
}

export interface Heat extends SyncFields {
  number: string;
  /** Номер плавильной карты */
  meltCard: string;
  date: string;
  /** Начало и конец плавки, ЧЧ:ММ */
  startTime: string;
  endTime: string;
  furnace?: string;
  grade: string;
  method: Method;
  min: Chem;
  max: Chem;
  plan: {
    good: number;
    molds: { weight: number; count: number }[];
    perTonGood: { shortPour: number; gates: number; pourScrap: number; slagScrap: number; burn: number };
  };
  stages: Stage[];
  results: HeatResults;
  note?: string;
}

export const chemVec = (c: Chem | undefined): ElVec => ELEMENTS.map((e) => c?.[e] ?? 0);

export interface MetalState {
  mass: number;
  el: ElVec;
}

export interface StageCalc {
  /** Откуда взято начальное состояние этапа */
  startFrom: 'none' | 'sample' | 'forecast';
  start: MetalState;
  rows: ChargeRow[];
  /** Масса нетто добавок этапа, т */
  addedNet: number;
  /** Масса элементов в добавках этапа, т */
  addedEl: ElVec;
  forecast: MetalState;
  forecastPct: ElVec;
  fact?: MetalState & { pct: ElVec };
  /** Угар на этапе, % от (начальная масса + добавки нетто) */
  burnPct?: number;
  /** Прогноз − факт, т: по массе металла и по элементам */
  massDelta?: number;
  elDelta?: ElVec;
}

export interface HeatTotals {
  /** Всего загружено нетто (все добавки всех этапов), т */
  chargedNet: number;
  chargedGross: number;
  chargedEl: ElVec;
  good: number;
  ingotCount: number;
  /** Всего металла с плавки: годное + недоливы + литники + скрап, т */
  metalOut: number;
  /** Угар (потери металла), т и % от загруженного нетто */
  burn: number;
  burnPct: number;
  /** Выход годного, % от загруженного нетто */
  yieldPct: number;
  /** Химсостав, по которому считается металл на выходе (ковшевая проба, иначе последняя проба) */
  outPct?: ElVec;
  elOut?: ElVec;
  /** Потери элементов, т и % от внесённого */
  elLoss?: ElVec;
  elLossPct?: ElVec;
}

const pctOf = (s: MetalState) => s.el.map((m) => (s.mass > 0 ? (100 * m) / s.mass : 0));

export function computeStages(heat: Pick<Heat, 'stages'>, rec: RecoveryTable = DEFAULT_RECOVERY, feK = FE_RECOVERY_DEFAULT): StageCalc[] {
  const out: StageCalc[] = [];
  let prev: { state: MetalState; from: 'sample' | 'forecast' } | null = null;
  for (const st of heat.stages) {
    const start: MetalState = prev ? { mass: prev.state.mass, el: prev.state.el.slice() } : { mass: 0, el: zeros() };
    const rows = st.additions.map((a) =>
      chargeRow({ name: a.name, kind: a.kind, method: st.method, mass: a.mass, contamination: a.contamination, chem: chemVec(a.chem) }, rec, feK),
    );
    const addedEl = zeros();
    const fel = start.el.slice();
    let fm = start.mass;
    rows.forEach((r) => {
      fm += r.forecastMass;
      for (let i = 0; i < N_EL; i++) {
        fel[i] += r.forecastEl[i];
        addedEl[i] += r.elMass[i];
      }
    });
    const forecast = { mass: fm, el: fel };
    const addedNet = sum(rows.map((r) => r.net));
    const c: StageCalc = { startFrom: prev ? prev.from : 'none', start, rows, addedNet, addedEl, forecast, forecastPct: pctOf(forecast) };
    if (st.sample && st.sample.mass > 0) {
      const pct = chemVec(st.sample.chem);
      const fact = { mass: st.sample.mass, el: pct.map((p) => (st.sample!.mass * p) / 100), pct };
      c.fact = fact;
      const input = start.mass + addedNet;
      c.burnPct = input > 0 ? ((input - fact.mass) * 100) / input : 0;
      c.massDelta = forecast.mass - fact.mass;
      c.elDelta = forecast.el.map((m, i) => m - fact.el[i]);
      prev = { state: { mass: fact.mass, el: fact.el }, from: 'sample' };
    } else {
      prev = { state: forecast, from: 'forecast' };
    }
    out.push(c);
  }
  return out;
}

export function computeTotals(heat: Heat, stages: StageCalc[]): HeatTotals {
  let chargedNet = 0, chargedGross = 0;
  const chargedEl = zeros();
  heat.stages.forEach((st, j) => {
    chargedGross += sum(st.additions.map((a) => a.mass));
    chargedNet += stages[j]?.addedNet ?? 0;
    stages[j]?.addedEl.forEach((m, i) => (chargedEl[i] += m));
  });
  const r = heat.results;
  const good = sum(r.ingots.map((i) => i.weight));
  const ingotCount = sum(r.ingots.map((i) => i.count));
  const metalOut = good + r.shortPour + r.gates + r.pourScrap + r.slagScrap;
  const burn = chargedNet - metalOut;
  const t: HeatTotals = {
    chargedNet,
    chargedGross,
    chargedEl,
    good,
    ingotCount,
    metalOut,
    burn: metalOut > 0 ? burn : 0,
    burnPct: metalOut > 0 && chargedNet > 0 ? (burn * 100) / chargedNet : 0,
    yieldPct: chargedNet > 0 ? (good * 100) / chargedNet : 0,
  };
  // химсостав на выходе: последняя введённая проба (ковшевая на разливке)
  const last = [...stages].reverse().find((s) => s.fact);
  if (last?.fact && metalOut > 0) {
    t.outPct = last.fact.pct;
    t.elOut = last.fact.pct.map((p) => (metalOut * p) / 100);
    t.elLoss = chargedEl.map((m, i) => m - t.elOut![i]);
    t.elLossPct = chargedEl.map((m, i) => (m > 0 ? (t.elLoss![i] * 100) / m : 0));
  }
  return t;
}

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));

export function newStage(kind: StageKind, method: Method): Stage {
  return { id: uid(), kind, name: STAGE_LABEL[kind], method, additions: [] };
}

export function newHeat(number: string): Omit<Heat, keyof SyncFields> {
  const method: Method = 'remelt';
  return {
    number,
    meltCard: '',
    date: new Date().toISOString().slice(0, 10),
    startTime: '',
    endTime: '',
    grade: '',
    method,
    min: {},
    max: {},
    plan: {
      good: 0,
      molds: [{ weight: 3.5, count: 0 }, { weight: 4.3, count: 0 }, { weight: 6.2, count: 0 }],
      perTonGood: { shortPour: 30, gates: 16, pourScrap: 3, slagScrap: 14, burn: 100 },
    },
    stages: [newStage('melt', method), newStage('refine', method), newStage('pour', method)],
    results: { ingots: [], shortPour: 0, gates: 0, pourScrap: 0, slagScrap: 0 },
  };
}

export { uid };
