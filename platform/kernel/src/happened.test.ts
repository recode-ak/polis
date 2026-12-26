import { describe, expect, it } from 'bun:test';
import * as v from 'valibot';
import {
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
