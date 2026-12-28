import { describe, expect, it } from 'bun:test';
import { TextBuilder } from 'dmg-ui/chat-ui';
import type { TaskFactVo } from './fact';
import { appendFacts, factLines } from './fact-lines';

const DUE = { label: 'Срок', text: '30 дек.' };

const parts = (...facts: (TaskFactVo | string)[]) =>
  appendFacts(new TextBuilder(), facts)
    .build()
    .map(({ text, styles }) => (styles.includes('bold') ? `<${text}>` : text));

describe('Строка «Подпись: значение»', () => {
  it('подпись жирная, строка — с новой', () => {
    expect(parts(DUE, { label: 'Кто', text: 'Вера' })).toEqual([
      '<Срок:>',
      ' 30 дек.\n',
      '<Кто:>',
      ' Вера',
    ]);
  });

  it.each([
    ['Склад: южный', ['<Склад:>', ' южный']],
    ['Встреча в 10:30', ['Встреча в 10:30']],
    ['Склад: южный: 2 этаж', ['<Склад:>', ' южный: 2 этаж']],
    ['Встреча в 10:30: зал', ['<Встреча в 10:30:>', ' зал']],
    ['Просто слова', ['Просто слова']],
    [`${'ю'.repeat(30)}: да`, [`<${'ю'.repeat(30)}:>`, ' да']],
    [`${'ю'.repeat(31)}: да`, [`${'ю'.repeat(31)}: да`]],
    [`${'ю'.repeat(31)}: да: нет`, [`${'ю'.repeat(31)}: да: нет`]],
    [': без подписи', [': без подписи']],
    ['Первая\nвторая: да', ['Первая\nвторая: да']],
    ['Склад: южный\nв углу', ['<Склад:>', ' южный\nв углу']],
  ])('готовая строка «%s»', (line, expected) => {
    expect(parts(line)).toEqual(expected);
  });

  it('готовые и свои — вместе', () => {
    expect(parts('Воды: ведро', DUE).join('')).toBe(
      '<Воды:> ведро\n<Срок:> 30 дек.',
    );
  });

  it('в уведомлении — простой текст', () => {
    expect(factLines([DUE])).toEqual(['Срок: 30 дек.']);
  });
});
