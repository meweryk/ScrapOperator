import { describe, expect, it } from 'vitest';
import { newer } from './UpdateBanner';

describe('сравнение версий', () => {
  it('учитывает числа, а не строки', () => {
    expect(newer('0.7.10', '0.7.9')).toBe(true);
    expect(newer('v0.8.0', '0.7.4')).toBe(true);
    expect(newer('0.7.4', '0.7.4')).toBe(false);
    expect(newer('0.7.3', '0.7.4')).toBe(false);
  });
});
