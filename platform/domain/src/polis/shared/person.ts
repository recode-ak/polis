import { TextFields } from '@polis/kernel';
import { F } from 'dmg-core';
import * as v from 'valibot';

/**
 * Человек в ответах модуля: идентификатор и имя, больше ничего. Имени нет —
 * справочник такого человека не знает.
 */
export const PersonVo = v.pipe(
  v.object({
    personId: F.uuid('человека'),
    name: v.optional(
      TextFields.line('Имя человека; нет — справочник такого не знает'),
    ),
  }),
  v.description('Человек'),
);

export type PersonVo = v.InferOutput<typeof PersonVo>;
