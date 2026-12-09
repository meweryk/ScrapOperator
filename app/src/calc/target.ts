import type { ElVec } from './elements';

/**
 * Расчётное содержание «ниже среднего» (принцип экономии ферросплавов):
 *   цель = (7·min + 3·max) / 10, например 10–11 % → 10,3 %.
 * Если нижняя граница не задана, в исходной программе цель = max.
 * onlyMaxFactor позволяет задать долю от max для таких элементов (1 = как в исходной программе).
 */
export function targetChem(min: ElVec, max: ElVec, onlyMaxFactor = 1): ElVec {
  return max.map((mx, i) => (min[i] !== 0 ? (7 * min[i] + 3 * mx) / 10 : mx * onlyMaxFactor));
}

export interface GradeCheck {
  errors: string[];
}

export function checkGrade(min: ElVec, max: ElVec): GradeCheck {
  const errors: string[] = [];
  const s = (v: ElVec) => v.reduce((a, b) => a + b, 0);
  if (s(max) > 100) errors.push(`Сумма верхних границ ${s(max).toFixed(2)} % превышает 100 %.`);
  if (s(min) > 100) errors.push(`Сумма нижних границ ${s(min).toFixed(2)} % превышает 100 %.`);
  max.forEach((mx, i) => {
    if (min[i] > 0 && mx > 0 && mx < min[i]) errors.push('Верхняя граница меньше нижней.');
  });
  return { errors: [...new Set(errors)] };
}
