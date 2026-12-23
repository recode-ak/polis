import { describe, expect, it } from 'bun:test';
import * as v from 'valibot';
import { actionInput } from './action-input';
import { TextFields } from './text-fields';

const schema = actionInput({
  basis: TextFields.line('Основание'),
  note: v.optional(TextFields.line('Заметка')),
});

const issues = (input: unknown) =>
  v
    .safeParse(schema, input)
    .issues?.map((issue) => [v.getDotPath(issue), issue.message]);

const NO_FIELD =
  'Такого поля нет: какие есть, сказано в описании операции; день и автора записи ставит система';

describe('actionInput', () => {
  it('поля на месте, необязательное не названо — вход принят', () => {
    expect(v.parse(schema, { basis: 'дизайн' })).toEqual({ basis: 'дизайн' });
  });

  it('поле не названо — отказ с подписью поля', () => {
    expect(issues({})).toEqual([['basis', 'Не заполнено: Основание']]);
  });

  it('лишнее поле — отказ, даже с именем из прототипа объекта', () => {
    for (const name of ['at', 'toString']) {
      const input = { basis: 'дизайн', [name]: 0 };
      expect(issues(input)).toEqual([[name, NO_FIELD]]);
    }
  });

  it('не объект — отказ говорит, что нужен объект', () => {
    for (const input of ['дизайн', 5, null, undefined]) {
      expect(issues(input)).toEqual([[null, 'Нужен объект с полями действия']]);
    }
  });

  it('у поля свой отказ — он и остаётся', () => {
    expect(issues({ basis: ' ' })).toEqual([
      ['basis', 'Нужен текст: пустое не подходит'],
    ]);
  });
});
