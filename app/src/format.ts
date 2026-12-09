export const num = (s: string | number | undefined): number => {
  if (s === undefined || s === '') return 0;
  const n = typeof s === 'number' ? s : parseFloat(String(s).replace(',', '.'));
  return isFinite(n) ? n : 0;
};
export const fmt = (x: number, d = 3) => (x ? (Math.round(x * 10 ** d) / 10 ** d).toLocaleString('ru-RU', { maximumFractionDigits: d }) : '');
export const kg = (t: number) => `${Math.round(t * 1000).toLocaleString('ru-RU')} кг`;
