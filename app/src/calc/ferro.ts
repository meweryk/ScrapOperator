import { N_EL, type ElVec } from './elements';

/**
 * Расчёт добавок ферросплавов методом последовательных приближений
 * (исходная функция payment). Каждый ферросплав подбирается по своему ведущему элементу:
 *
 *   x = M · (a − c) / (K · (f − a))
 *
 * M — масса расплава, c — текущее содержание, a — расчётное (ниже среднего),
 * f — содержание ведущего элемента в сплаве, K — усвоение ведущего элемента.
 * После каждой итерации пересчитываются масса и химсостав расплава с учётом всех
 * элементов каждого ферросплава, поэтому взаимное влияние сплавов учитывается.
 */
export interface FerroAlloyInput {
  /** Индекс ведущего элемента в ELEMENTS */
  lead: number;
  /** Химсостав сплава, % */
  chem: ElVec;
  name?: string;
}

export interface FerroInput {
  /** Масса расплава (взвешенного полупродукта), т */
  meltMass: number;
  /** Химсостав расплава, % */
  meltPct: ElVec;
  /** Расчётное содержание, % */
  target: ElVec;
  alloys: FerroAlloyInput[];
  /** Усвоение элементов из ферросплавов */
  K: ElVec;
  /**
   * Прирост массы расплава:
   *  'lead' — как в исходной программе: x · K(ведущего);
   *  'full' — x · (Σ f_i·K_i + Fe·K_Fe)/100.
   */
  massGain?: 'lead' | 'full';
  feRecovery?: number;
  /** Число итераций; по умолчанию как в исходной программе: 1 + 2^n (n — число сплавов), для одного сплава 1. */
  iterations?: number;
}

export interface FerroResult {
  /** Масса каждого ферросплава, т */
  masses: number[];
  /** Прогноз массы расплава после добавок, т */
  meltMass: number;
  /** Прогноз химсостава после добавок, % */
  meltPct: ElVec;
  warnings: string[];
}

export function calcFerro(inp: FerroInput): FerroResult {
  const { alloys, K, target } = inp;
  const n = alloys.length;
  const warnings: string[] = [];
  if (!(inp.meltMass > 0)) {
    return { masses: alloys.map(() => 0), meltMass: inp.meltMass, meltPct: inp.meltPct.slice(), warnings: ['Не задана масса расплава.'] };
  }
  const iter = inp.iterations ?? (n !== 1 ? 1 + Math.pow(2, n) : 1);
  const massGain = inp.massGain ?? 'lead';
  const feK = inp.feRecovery ?? 0.939;
  const masses = new Array(n).fill(0);
  let M = inp.meltMass;
  let pct = inp.meltPct.slice();
  const clamped = new Set<number>();

  for (let it = 0; it < iter; it++) {
    const step = new Array(n).fill(0);
    for (let j = 0; j < n; j++) {
      const k = alloys[j].lead;
      const f = alloys[j].chem[k];
      let x = (M * (target[k] - pct[k])) / (K[k] * (f - target[k]));
      if (!isFinite(x)) x = 0;
      if (masses[j] + x < 0) {
        x = -masses[j];
        clamped.add(j);
      }
      step[j] = x;
      masses[j] += x;
    }
    let newM = M;
    for (let j = 0; j < n; j++) {
      if (massGain === 'lead') {
        newM += step[j] * K[alloys[j].lead];
      } else {
        const c = alloys[j].chem;
        let s = 0, el = 0;
        for (let i = 0; i < N_EL; i++) {
          s += c[i] * K[i];
          el += c[i];
        }
        newM += (step[j] * (s + Math.max(0, 100 - el) * feK)) / 100;
      }
    }
    const newPct = pct.map((p, i) => {
      let m = (M * p) / 100;
      for (let j = 0; j < n; j++) m += (step[j] * K[i] * alloys[j].chem[i]) / 100;
      return (100 * m) / newM;
    });
    M = newM;
    pct = newPct;
  }
  clamped.forEach((j) => {
    if (masses[j] <= 1e-9) warnings.push(`${alloys[j].name ?? 'Ферросплав'}: содержание ведущего элемента уже не ниже расчётного, добавка не нужна.`);
  });
  return { masses, meltMass: M, meltPct: pct, warnings };
}
