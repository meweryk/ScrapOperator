import { describe, expect, it } from 'vitest';
import { bestCandidate, elementOf, groupRows, numberOf, parseAdditions, parseChem, rowsFromText, type CatalogItem, type OcrWord } from './parse';

describe('распознавание: элементы и числа', () => {
  it('символы элементов, в т. ч. кириллица и ошибки OCR', () => {
    expect(elementOf('C')).toBe('C');
    expect(elementOf('С')).toBe('C'); // кириллица
    expect(elementOf('Мп')).toBe('Mn');
    expect(elementOf('Сг')).toBe('Cr');
    expect(elementOf('SI')).toBe('Si');
    expect(elementOf('AI')).toBe('Al');
    expect(elementOf('Ni,%')).toBe('Ni');
    expect(elementOf('Углерод')).toBe('C');
    expect(elementOf('Марганец:')).toBe('Mn');
    expect(elementOf('c')).toBeNull();
    expect(elementOf('Проба')).toBeNull();
    expect(elementOf('Ковш')).toBeNull();
  });
  it('числа', () => {
    expect(numberOf('0,12')).toBe(0.12);
    expect(numberOf('.012')).toBe(0.012);
    expect(numberOf('<0.005')).toBe(0.005);
    expect(numberOf('O.15')).toBe(0.15);
    expect(numberOf('12,8%')).toBe(12.8);
    expect(numberOf('Пр.1')).toBeNull();
    expect(numberOf('C')).toBeNull();
    expect(numberOf('024')).toBe(0.24); // потерянная запятая
    expect(numberOf('0021')).toBe(0.021);
  });
});

describe('распознавание: химсостав', () => {
  it('таблица с шапкой и несколькими пробами', () => {
    const rows = rowsFromText(
      [
        'Плавка 12345   Марка 20Х13',
        'Проба   C     Si    Mn    P      S      Cr     Ni',
        'Пр.1   0,18  0,35  0,52  0,021  0,012  12,8   0,25',
        'Ковш   0,20  0,33  0,50  0,022  0,010  13,1   0,24',
      ].join('\n'),
    );
    const c = parseChem(rows);
    expect(c).toHaveLength(2);
    expect(c[0].label).toBe('Пр.1');
    expect(c[0].chem).toEqual({ C: 0.18, Si: 0.35, Mn: 0.52, P: 0.021, Cr: 12.8, Ni: 0.25 });
    expect(c[0].extra).toEqual({ S: 0.012 });
    expect(c[1].label).toBe('Ковш');
    expect(c[1].chem.Cr).toBe(13.1);
  });

  it('пропуск значения в строке не сдвигает колонки', () => {
    const rows = rowsFromText(['     C     Si    Mn    Cr', 'A   0,18        0,52  12,8'].join('\n'));
    expect(parseChem(rows)[0].chem).toEqual({ C: 0.18, Mn: 0.52, Cr: 12.8 });
  });

  it('шапка, распознанная кириллицей (С, Мп, Сг)', () => {
    const rows = rowsFromText(['С     Мп    Сг    Ni', '0.12  0.55  1.05  0.10'].join('\n'));
    expect(parseChem(rows)[0].chem).toEqual({ C: 0.12, Mn: 0.55, Cr: 1.05, Ni: 0.1 });
  });

  it('ошибки шапки: «№» вместо Ni, «5» вместо S', () => {
    const rows = rowsFromText(['C     Cr    №     5     Cu', '0.12  1.05  0.21  0.012 0.15'].join('\n'));
    const c = parseChem(rows)[0];
    expect(c.chem).toEqual({ C: 0.12, Cr: 1.05, Ni: 0.21, Cu: 0.15 });
    expect(c.extra).toEqual({ S: 0.012 });
  });

  it('запись в строку', () => {
    const c = parseChem(rowsFromText('Проба 2: C=0,12; Mn=0,55; Si 0.30 Cr - 1,1'));
    expect(c[0].chem).toEqual({ C: 0.12, Mn: 0.55, Si: 0.3, Cr: 1.1 });
  });

  it('столбцом по элементам, несколько проб', () => {
    const c = parseChem(rowsFromText(['Углерод 0,12 0,15', 'Кремний 0,25 0,27', 'Марганец 0,55 0,60', 'Сера 0,010 0,012'].join('\n')));
    expect(c).toHaveLength(2);
    expect(c[0].chem).toEqual({ C: 0.12, Si: 0.25, Mn: 0.55 });
    expect(c[1].chem).toEqual({ C: 0.15, Si: 0.27, Mn: 0.6 });
    expect(c[1].extra).toEqual({ S: 0.012 });
  });

  it('по умолчанию выбирается вариант с наибольшим числом элементов', () => {
    const c = parseChem(rowsFromText(['C=0.1 Mn=0.5', '', '     C     Si    Mn    Cr', 'A   0,18  0,3   0,52  12,8'].join('\n')));
    expect(bestCandidate(c)).toBe(c.findIndex((x) => x.source === 'table'));
  });

  it('слова собираются в строки по координатам, даже если блоки перемешаны', () => {
    const w = (text: string, x: number, y: number): OcrWord => ({ text, x0: x, x1: x + 30, y0: y, y1: y + 20 });
    // Tesseract отдал таблицу по столбцам — восстанавливаем строки
    const words = [w('C', 100, 10), w('0.18', 95, 52), w('Si', 200, 11), w('0.35', 195, 50), w('Mn', 300, 9), w('0.52', 295, 51)];
    const rows = groupRows(words);
    expect(rows.map((r) => r.text)).toEqual(['C Si Mn', '0.18 0.35 0.52']);
    expect(parseChem(rows)[0].chem).toEqual({ C: 0.18, Si: 0.35, Mn: 0.52 });
  });
});

describe('распознавание: добавки', () => {
  const cat: CatalogItem[] = [
    { id: 'f1', name: 'ФХ800', alt: ['Феррохром'], kind: 'ferro', source: 'ferro', chem: { Cr: 65 } },
    { id: 'f2', name: 'ФС65', kind: 'ferro', source: 'ferro', chem: { Si: 65 } },
    { id: 'f3', name: 'ФС45', kind: 'ferro', source: 'ferro', chem: { Si: 45 } },
    { id: 's1', name: '3А', kind: 'scrap', source: 'scrap', chem: { C: 0.3 } },
  ];
  it('строки с массой и единицами, поиск в справочнике', () => {
    const rows = rowsFromText(['Наименование   Масса', '1. ФX800  350 кг', '2. ФС 65  120 кг', 'Лом 3А    12,5 т', 'Итого 482'].join('\n'));
    const a = parseAdditions(rows, cat);
    expect(a).toHaveLength(3);
    expect(a[0]).toMatchObject({ name: 'ФX800', mass: 350, unit: 'kg' });
    expect(a[0].match?.id).toBe('f1');
    expect(a[1].match?.id).toBe('f2');
    expect(a[2]).toMatchObject({ mass: 12.5, unit: 't' });
    expect(a[2].match?.id).toBe('s1');
  });
  it('нечёткое совпадение с маркой (ошибки распознавания)', () => {
    const a = parseAdditions(rowsFromText(['Масса, кг', '2 ФСб5   85', '3 OMH78  60'].join('\n')), [...cat, { id: 'f4', name: 'ФМн78', kind: 'ferro', source: 'ferro', chem: { Mn: 78 } }]);
    expect(a.map((x) => x.match?.id)).toEqual(['f2', 'f4']);
  });
  it('без единиц: большие числа — килограммы', () => {
    const a = parseAdditions(rowsFromText(['Феррохром 240', 'Неизвестный сплав 0,8'].join('\n')), cat);
    expect(a[0]).toMatchObject({ unit: 'kg', mass: 240 });
    expect(a[0].match?.id).toBe('f1');
    expect(a[1]).toMatchObject({ unit: 't', mass: 0.8 });
    expect(a[1].match).toBeUndefined();
  });
});
