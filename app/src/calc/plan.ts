/** Расчёт необходимой массы шихты для выплавки заданного годного (исходная функция teor). */
export interface ChargePlanInput {
  /** Масса годного, т */
  good: number;
  /** Изложницы: развес, т и количество, шт */
  molds: { weight: number; count: number }[];
  /** Плановые отходы и угар, кг на тонну годного */
  perTonGood: {
    shortPour: number; // недоливок
    gates: number; // литники
    pourScrap: number; // скрап разливки
    slagScrap: number; // скрап из шлака
    burn: number; // угар
  };
}

export interface ChargePlan {
  moldsTotal: number;
  shortPour: number;
  gates: number;
  pourScrap: number;
  slagScrap: number;
  burn: number;
  /** Плановый вес металлошихты и ферросплавов, т */
  charge: number;
  /** Плановый вес жидкого металла, т (шихта − угар) */
  liquid: number;
  warnings: string[];
}

export function planCharge(inp: ChargePlanInput): ChargePlan {
  const g = inp.good;
  const k = inp.perTonGood;
  const moldsTotal = inp.molds.reduce((a, m) => a + m.weight * m.count, 0);
  const shortPour = (g * k.shortPour) / 1000;
  const gates = (g * k.gates) / 1000;
  const pourScrap = (g * k.pourScrap) / 1000;
  const slagScrap = (g * k.slagScrap) / 1000;
  const burn = (g * k.burn) / 1000;
  const charge = g + shortPour + gates + pourScrap + slagScrap + burn;
  const liquid = charge - burn;
  const warnings: string[] = [];
  if (moldsTotal > 0 && moldsTotal < g)
    warnings.push(`Суммарный развес изложниц ${r3(moldsTotal)} т меньше запланированного веса годного ${r3(g)} т.`);
  if (moldsTotal > charge)
    warnings.push(`Суммарный развес изложниц ${r3(moldsTotal)} т превышает необходимый на выплавку вес шихты ${r3(charge)} т.`);
  return { moldsTotal, shortPour, gates, pourScrap, slagScrap, burn, charge, liquid, warnings };
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;
