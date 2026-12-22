import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPeopleUcDef } from '../../../users/contract';
import { PersonVo } from '../../shared/person';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisFields, PolisState } from '../polis.state';

/** Открыто всем, и гостю. Компанию называют идентификатором или именем. */
export const GetPolisUcDef = UseCaseDef.define({
  name: 'getPolis',
  label: 'Компания',
  description:
    'Компания сейчас: руководитель, путь к голосу и день, с которого он действует, члены.',
  type: 'query',
  aggregate: PolisArDef,
  callers: ['guest', 'user', 'system'],
  visible: true,
  policy: allowAll,
  calls: [GetPeopleUcDef],
  input: v.union(
    [
      v.strictObject({ polisId: PolisState.entries.uuid }),
      v.strictObject({ name: PolisFields.name }),
    ],
    'Нужно одно из двух: идентификатор компании или имя',
  ),
  output: v.object({
    polisId: PolisState.entries.uuid,
    name: PolisFields.name,
    description: PolisState.entries.description,
    since: F.timestamp('регистрации'),
    leader: PersonVo,
    voicePath: v.pipe(
      v.optional(
        v.object({
          text: PolisFields.voicePath,
          since: F.timestamp('начала действия'),
        }),
      ),
      v.description('Как здесь получают голос; нет — не записано'),
    ),
    members: v.pipe(
      v.array(
        v.object({
          person: PersonVo,
          since: F.timestamp('вступления'),
          voice: F.boolean('Есть голос'),
        }),
      ),
      v.description('Члены компании'),
    ),
  }),
  errors: [PolisErrors.NOT_FOUND],
});
