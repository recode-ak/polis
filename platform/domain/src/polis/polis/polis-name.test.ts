import { describe, expect, it } from 'bun:test';
import { PolisName } from './polis-name';

const same = (a: string, b: string) => new PolisName(a).isSame(b);

describe('PolisName.isSame', () => {
  it('регистр, лишние пробелы и невидимые знаки имён не различают', () => {
    expect(same('u7-dev', 'U7-DEV')).toBe(true);
    expect(same('Открытая школа', '  открытая   Школа ')).toBe(true);
    expect(same('u7-dev', 'u7\u200b-dev\u2800')).toBe(true);
    expect(same('u7-dev', 'ｕ7-dev')).toBe(true);
    // Невидимый знак между буквой и её ударением не прячет ту же букву.
    expect(same('caf\u00e9', 'cafe\u034f\u0301')).toBe(true);
  });

  it('знак, который рисуется пустым местом, — это пробел', () => {
    for (const blank of ['\u2800', '\u3164', '\uffa0']) {
      expect(same('Открытая школа', `Открытая${blank}школа`)).toBe(true);
    }
  });

  it('разные имена — разные', () => {
    expect(same('u7-dev', 'u7 dev')).toBe(false);
    expect(same('u7-dev', 'u7-devs')).toBe(false);
    expect(same('u7 dev', 'u7dev')).toBe(false);
  });
});
