/** Порядок элементов как в исходной программе ScrapOperator (js/scrap.js). */
export const ELEMENTS = ['C', 'Ni', 'Cr', 'Mo', 'P', 'Cu', 'Mn', 'W', 'V', 'Co', 'Si', 'Ti', 'Al', 'Nb'] as const;
export type Element = (typeof ELEMENTS)[number];
export const N_EL = ELEMENTS.length;

/** Вектор по элементам: индекс = позиция в ELEMENTS. Проценты или тонны — зависит от контекста. */
export type ElVec = number[];

export const zeros = (): ElVec => new Array(N_EL).fill(0);

/** Частичная запись {Cr: 65, C: 7} → вектор. */
export function vec(partial: Partial<Record<Element, number>>): ElVec {
  const v = zeros();
  ELEMENTS.forEach((e, i) => {
    v[i] = partial[e] ?? 0;
  });
  return v;
}

export function toRecord(v: ElVec): Partial<Record<Element, number>> {
  const r: Partial<Record<Element, number>> = {};
  ELEMENTS.forEach((e, i) => {
    if (v[i]) r[e] = v[i];
  });
  return r;
}

export const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
export const idx = (e: Element) => ELEMENTS.indexOf(e);
