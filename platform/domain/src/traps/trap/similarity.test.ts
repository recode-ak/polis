import { describe, expect, it } from 'bun:test';
import { shareFound, similarity, stems } from './similarity';

describe('основы слов', () => {
  it('словоформы сходятся, служебные слова и одиночные знаки уходят', () => {
    expect(stems('Автозагрузка расширений в Pi')).toEqual(
      stems('автозагрузка расширения pi'),
    );
    expect(stems('и в на для the of 1')).toEqual(new Set());
  });

  it('camelCase делится на слова', () => {
    expect(stems('isoDateTime')).toEqual(new Set(['iso', 'date', 'time']));
    expect(stems('R-valibot-isoDateTime-format').has('valib')).toBe(true);
  });
});

describe('взаимная схожесть', () => {
  it('те же слова — 1, ни одного общего — 0, пустое не похоже ни на что', () => {
    expect(similarity(stems('tmux скроллинг'), stems('tmux скроллингом'))).toBe(
      1,
    );
    expect(similarity(stems('biome json'), stems('telegram бот'))).toBe(0);
    expect(similarity(stems(''), stems(''))).toBe(0);
  });

  it('та же беда другими словами ближе, чем другая беда того же инструмента', () => {
    const a = stems(
      'Автозагрузка расширений в Pi из глобального каталога pi extensions settings',
    );
    const same = stems(
      'Автозагрузка расширений в Pi из глобальной директории pi extensions cli',
    );
    const other = stems(
      'Постоянный запрос разрешений на команды в агенте Pi permissions',
    );
    expect(similarity(a, same)).toBeGreaterThan(0.6);
    expect(similarity(a, other)).toBeLessThan(0.3);
  });
});

describe('доля слов, которые нашлись', () => {
  const text = 'рассинхронизация формата json и форматтером biome';

  it.each([
    ['ошибка форматтера biome json', 0.75],
    ['biome', 1],
    ['telegram бот', 0],
    ['', 0],
  ])('«%s» — %d', (query, share) => {
    expect(shareFound(stems(query), stems(text))).toBe(share);
  });

  it('часть составного имени: iso → isoDateTime', () => {
    const found = stems('R-valibot-isoDateTime Valibot отклоняет Z');
    expect(shareFound(stems('valibot iso дата'), found)).toBeGreaterThan(0.5);
  });
});
