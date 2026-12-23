import { F } from 'dmg-core';
import * as v from 'valibot';
import { TextFields } from './text-fields';

/** Человек в ответах операций: идентификатор и имя, больше ничего. */
export const PersonVo = v.pipe(
  v.object({
    personId: F.uuid('человека'),
    name: v.optional(
      TextFields.line(
        'Имя человека; нет — он не назвался, сервис людей такого не знает или не ответил, а раньше polis этого человека не видел',
      ),
    ),
  }),
  v.description('Человек'),
);

export type PersonVo = v.InferOutput<typeof PersonVo>;
