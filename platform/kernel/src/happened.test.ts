import { describe, expect, it } from 'bun:test';
import * as v from 'valibot';
import {
  dayOf,
  HappenedVo,
  ImportedInput,
  LateInput,
  LateOrImportedInput,
} from './happened';

const day = '2025-05-14';

describe('день события на входе', () => {
  it.each([
    ['вступление и уход', LateInput, [{ day }, { day, approximate: true }]],
    [
      'перемены участника',
      LateOrImportedInput,
      [{ day }, { day, imported: true }, { day, imported: false }],
    ],
    [
      'заведение, итог, закрытие',
      ImportedInput,
      [
        { day, imported: true },
        { day, imported: true, approximate: false },
      ],
    ],
  ] as const)('%s: можно', (_, schema, inputs) => {
    for (const input of inputs) {
      expect(v.parse(schema, input) as object).toEqual(input);
    }
  });

  it.each([
    ['«перенесено» о себе', LateInput, { day, imported: true }],
    ['без «перенесено»', ImportedInput, { day }],
    ['«перенесено» — нет', ImportedInput, { day, imported: false }],
    ['незнакомое поле', LateOrImportedInput, { day, moved: true }],
    ['без дня', LateOrImportedInput, { imported: true }],
    ['дня нет в календаре', LateOrImportedInput, { day: '2025-02-30' }],
    ['миг вместо дня', LateOrImportedInput, { day: 1_747_180_800_000 }],
  ] as const)('%s — отказ', (_, schema, input) => {
    expect(v.is(schema, input)).toBe(false);
  });

  it('в хранении поле другой версии — отказ, а не тихое стирание', () => {
    expect(v.is(HappenedVo, { day, author: 'x' })).toBe(false);
  });
});

describe('dayOf', () => {
  // 20:00 UTC — в Астане уже 15 мая.
  const at = Date.UTC(2025, 4, 14, 20);

  it('не назван — день записи по UTC, а не по местному поясу', () => {
    expect(dayOf({ at })).toBe('2025-05-14');
  });

  it('назван — он', () => {
    expect(dayOf({ at, happened: { day: '2025-05-01' } })).toBe('2025-05-01');
  });
});
