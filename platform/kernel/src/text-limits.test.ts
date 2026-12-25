import { describe, expect, it } from 'bun:test';
import { IssueText } from 'dmg-core';
import * as v from 'valibot';
import { TextFields } from './text-fields';
import { TextLimits } from './text-limits';

// Предел стоит только во входе действий: он уточняет готовое поле, не меняя ни
// его обрезки, ни описания.

const line = TextLimits.line(TextFields.line('Имя'));
const block = TextLimits.block(TextFields.block('Путь'));

const messages = (schema: v.GenericSchema, input: unknown) =>
  v
    .safeParse(schema, input)
    .issues?.map((issue) => IssueText.of(schema, issue));

describe.each([
  ['line', line, 500],
  ['block', block, 4000],
] as const)('TextLimits.%s', (_, schema, max) => {
  const tooLong = `Слишком длинно: можно до ${max} знаков`;

  it(`ровно ${max} знаков — принято, на знак больше — отказ`, () => {
    expect(v.parse(schema, 'я'.repeat(max))).toHaveLength(max);
    expect(messages(schema, 'я'.repeat(max + 1))).toEqual([tooLong]);
  });

  it('края не в счёт: считается то, что запишется', () => {
    expect(v.parse(schema, `  ${'я'.repeat(max)} \r\n`)).toHaveLength(max);
  });

  it('пустое и не текст — только отказ поля', () => {
    for (const input of [' '.repeat(max + 1), 5, null]) {
      expect(messages(schema, input)).toEqual([
        'Нужен текст: пустое не подходит',
      ]);
    }
  });
});

describe('TextLimits: прочее', () => {
  it('перевод строки Windows — один знак', () => {
    const text = `${'я'.repeat(1999)}\r\n${'я'.repeat(2000)}`;
    expect(v.parse(block, text)).toHaveLength(4000);
  });

  it('необязательное и null: без текста проходят, длинный — нет', () => {
    const field = TextLimits.line(
      v.optional(v.nullable(TextFields.line('Заказчик'))),
    );
    const schema = v.object({ customer: field });

    for (const input of [{}, { customer: undefined }, { customer: null }]) {
      expect(v.safeParse(schema, input).success).toBe(true);
    }
    expect(messages(schema, { customer: 'я'.repeat(501) })).toEqual([
      'Слишком длинно: можно до 500 знаков',
    ]);
  });

  it('описание поля прежнее', () => {
    expect(v.getDescription(line)).toBe('Имя');
  });
});
