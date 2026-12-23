import { allowAll, F, type OutputOf, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { UserArDef } from '../user.ar';
import { UserState } from '../user.state';

/**
 * Имена людей для других модулей. Человеку и гостю операция закрыта: иначе
 * любой узнавал бы имя того, кто ни в одной компании не состоит.
 */
export const GetPeopleUcDef = UseCaseDef.define({
  name: 'getPeople',
  label: 'Имена людей',
  description:
    'По списку идентификаторов — имена людей и те идентификаторы, которых справочник не знает. Только для других модулей.',
  type: 'query',
  aggregate: UserArDef,
  callers: ['system'],
  policy: allowAll,
  input: v.strictObject({
    personIds: v.pipe(
      v.array(F.uuid('человека')),
      v.description('О ком спрашивают'),
    ),
  }),
  output: v.object({
    people: v.pipe(
      v.array(v.pick(UserState, ['uuid', 'name'])),
      v.description('Кого справочник знает'),
    ),
    unknown: v.pipe(
      v.array(F.uuid('человека')),
      v.description('Кого справочник не знает'),
    ),
  }),
  errors: [],
});

/** Ответ справочника — вход правил и ответов вызывающих модулей. */
export type People = OutputOf<typeof GetPeopleUcDef>;
