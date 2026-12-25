import { describe, expect, it } from 'bun:test';
import { IssueText } from 'dmg-core';
import * as v from 'valibot';
import { actionInput } from './action-input';
import { TextFields } from './text-fields';

const schema = actionInput({
  basis: TextFields.line('Основание'),
  note: v.optional(TextFields.line('Заметка')),
});

/** Что получит вызвавший: путь поля и слова. */
const issues = (input: unknown) =>
  v
    .safeParse(schema, input)
    .issues?.map((issue) => [v.getDotPath(issue), IssueText.of(schema, issue)]);

describe('actionInput', () => {
  it('поля на месте, необязательное не названо — вход принят', () => {
    expect(v.parse(schema, { basis: 'дизайн' })).toEqual({ basis: 'дизайн' });
  });

  it('поле не названо — отказ у этого поля', () => {
    expect(issues({})).toEqual([['basis', 'Поле не заполнено']]);
  });

  it('лишнее поле — отказ, даже с именем из прототипа объекта', () => {
    for (const name of ['at', 'toString']) {
      const input = { basis: 'дизайн', [name]: 0 };
      expect(issues(input)).toEqual([[name, 'Такого поля нет']]);
    }
  });

  it('не объект — отказ говорит, что нужен объект', () => {
    for (const input of [5, null, undefined]) {
      expect(issues(input)).toEqual([[null, 'Нужен объект с полями']]);
    }
    expect(issues('дизайн')).toEqual([
      [null, 'Нужен объект с полями, а не текст'],
    ]);
  });

  it('у поля свой отказ — он и остаётся', () => {
    expect(issues({ basis: ' ' })).toEqual([
      ['basis', 'Нужен текст: пустое не подходит'],
    ]);
  });
});
