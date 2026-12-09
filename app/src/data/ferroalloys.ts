import type { Element } from '../calc';

export interface FerroSeed {
  name: string;
  grade: string;
  lead: Element;
  chem: Partial<Record<Element, number>>;
}

/** Типовые (прикидочные) составы. Точный состав — по входному контролю партии, правится в добавке. */
export const FERRO_SEED: FerroSeed[] = [
  { name: 'Ферромолибден', grade: 'ФМо60', lead: 'Mo', chem: { Mo: 60, Si: 1, C: 0.05, Cu: 0.5, P: 0.05 } },
  { name: 'Феррованадий', grade: 'ФВд50', lead: 'V', chem: { V: 50, C: 0.5, Si: 2, Al: 2.5, P: 0.08 } },
  { name: 'Феррованадий', grade: 'ФВд80', lead: 'V', chem: { V: 80, C: 0.3, Si: 1.5, Al: 2, P: 0.06 } },
  { name: 'Феррохром высокоуглеродистый', grade: 'ФХ800', lead: 'Cr', chem: { Cr: 65, C: 8, Si: 2, P: 0.03 } },
  { name: 'Феррохром низкоуглеродистый', grade: 'ФХ010', lead: 'Cr', chem: { Cr: 65, C: 0.1, Si: 1.5, P: 0.03 } },
  { name: 'Ферросилиций', grade: 'ФС45', lead: 'Si', chem: { Si: 45, Mn: 0.6, Cr: 0.5, Al: 1, P: 0.05 } },
  { name: 'Ферросилиций', grade: 'ФС55', lead: 'Si', chem: { Si: 55, Mn: 0.5, Cr: 0.4, Al: 1.5, P: 0.05 } },
  { name: 'Ферросилиций', grade: 'ФС65', lead: 'Si', chem: { Si: 65, Mn: 0.4, Cr: 0.4, Al: 2, P: 0.05 } },
  { name: 'Ферросилиций', grade: 'ФС75', lead: 'Si', chem: { Si: 75, Mn: 0.4, Cr: 0.3, Al: 2, P: 0.05 } },
  { name: 'Ферромарганец', grade: 'ФМн78', lead: 'Mn', chem: { Mn: 78, C: 7, Si: 2, P: 0.35 } },
  { name: 'Силикомарганец', grade: 'МнС17', lead: 'Mn', chem: { Mn: 65, Si: 17, C: 2, P: 0.35 } },
  { name: 'Ферровольфрам', grade: 'ФВ70', lead: 'W', chem: { W: 70, Mn: 0.3, Si: 0.5, C: 0.2 } },
  { name: 'Ферротитан', grade: 'ФТи70', lead: 'Ti', chem: { Ti: 70, Al: 5, Si: 0.5 } },
  { name: 'Феррониобий', grade: 'ФНб58', lead: 'Nb', chem: { Nb: 58, Si: 2, Al: 2 } },
  { name: 'Никель', grade: 'Н-1', lead: 'Ni', chem: { Ni: 99.9 } },
  { name: 'Кобальт', grade: 'К1', lead: 'Co', chem: { Co: 99.3 } },
];
