/**
 * Типовое (прикидочное) содержание углерода и фосфора по разделам таблицы скрапа:
 * в исходной таблице этих элементов нет. Точный состав берётся по входному контролю партии.
 */
export function typicalCP(section: string, group?: string | null): { C: number; P: number } {
  const s = section.toUpperCase();
  const g = (group ?? '').toLowerCase();
  if (s.startsWith('НИЗКОЛЕГ')) return { C: 0.35, P: 0.03 };
  if (s.includes('НЕРЖАВЕЮЩИЕ') && s.includes('< 5')) {
    if (g.startsWith('хромистые')) return { C: 0.2, P: 0.03 };
    return { C: 0.12, P: 0.035 };
  }
  if (s.includes('НЕРЖАВЕЮЩИЕ')) return { C: 0.08, P: 0.035 };
  if (s.startsWith('ИНСТРУМЕНТ')) {
    if (g.startsWith('никельсодерж')) return { C: 0.55, P: 0.03 };
    return { C: 1.0, P: 0.03 };
  }
  if (s.startsWith('БЫСТРОРЕЖ')) return { C: 0.85, P: 0.03 };
  if (s.startsWith('ЖАРОПРОЧН')) return { C: 0.1, P: 0.02 };
  if (s.startsWith('ВЫСОКОМАРГ')) return { C: 1.1, P: 0.08 };
  return { C: 0.1, P: 0.03 };
}
