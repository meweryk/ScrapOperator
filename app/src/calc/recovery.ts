import type { ElVec } from './elements';

/** Метод выплавки (как в исходной программе: 1, 2, 3). */
export type Method = 'oxidation' | 'remelt' | 'induction';
export type MaterialKind = 'scrap' | 'ferro';

export const METHOD_LABEL: Record<Method, string> = {
  oxidation: 'Полное окисление',
  remelt: 'Переплав отходов',
  induction: 'Индукционная печь',
};

/** Усвоение железа при расчёте прогноза массы расплава (исходная программа: 0.939). */
export const FE_RECOVERY_DEFAULT = 0.939;

/**
 * Коэффициенты усвоения из исходной программы (select_K_ass).
 * Порядок: C, Ni, Cr, Mo, P, Cu, Mn, W, V, Co, Si, Ti, Al, Nb.
 */
export const DEFAULT_RECOVERY: Record<Method, Record<MaterialKind, ElVec>> = {
  oxidation: {
    scrap: [0.3, 0.98, 0.8, 0.9, 0.3, 0.95, 0.55, 0.9, 0.1, 0.97, 0.1, 0.1, 0.1, 0.5],
    ferro: [0.3, 0.98, 0.87, 0.93, 0.3, 0.97, 0.95, 0.95, 0.1, 0.97, 0.1, 0.1, 0.1, 0.5],
  },
  remelt: {
    scrap: [0.8, 0.98, 0.95, 0.95, 0.97, 0.95, 0.9, 0.9, 0.6, 0.97, 0.7, 0.8, 0.1, 0.8],
    ferro: [0.8, 0.98, 0.95, 0.97, 0.97, 0.97, 0.95, 0.95, 0.95, 0.97, 0.7, 0.65, 0.75, 0.95],
  },
  induction: {
    scrap: [0.9, 0.97, 0.85, 0.97, 0.97, 0.97, 0.8, 0.95, 0.85, 0.97, 0.8, 0.7, 0.7, 0.95],
    ferro: [0.9, 0.97, 0.95, 0.99, 0.97, 0.97, 0.9, 0.95, 0.95, 0.97, 0.95, 0.9, 0.75, 0.95],
  },
};
