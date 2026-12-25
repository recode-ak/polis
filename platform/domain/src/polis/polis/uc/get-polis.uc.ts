import { actionInput, PersonVo } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisFields, PolisState } from '../polis.state';

/** Открыто всем, и гостю. Компанию называют идентификатором или именем. */
const GET_POLIS = {
  name: 'getPolis',
  label: 'Компания',
  description:
    'Компания сейчас: руководитель, описание и путь к голосу с днём, с которого действуют, члены и день, с которого у них голос и с которого они организаторы. Организаторы ведут компанию наравне с руководителем, он среди них всегда. Описания или пути нет в ответе — компания их не записала. Находится и по прежнему имени.',
  type: 'query',
  aggregate: PolisArDef,
  callers: ['guest', 'user', 'system'],
  visible: true,
  policy: allowAll,
  input: v.union(
    [
      actionInput({ polisId: PolisState.entries.uuid }),
      actionInput({ name: PolisFields.name }),
    ],
    'Нужно одно из двух: идентификатор компании или имя',
  ),
  output: v.object({
    polisId: PolisState.entries.uuid,
    name: PolisFields.name,
    description: v.pipe(
      v.optional(
        v.object({
          text: PolisFields.description,
          since: F.timestamp('начала действия'),
        }),
      ),
      v.description('Описание компании; нет — не записано'),
    ),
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
          voiceSince: v.pipe(
            v.optional(F.timestamp('получения голоса')),
            v.description('С какого дня голос; нет — голоса нет'),
          ),
          organizerSince: v.pipe(
            v.optional(F.timestamp('вступления в организаторы')),
            v.description('С какого дня организатор; нет — не организатор'),
          ),
        }),
      ),
      v.description('Члены компании'),
    ),
  }),
  errors: [PolisErrors.NOT_FOUND],
} as const;

export const GetPolisUcDef = UseCaseDef.define({
  ...GET_POLIS,
  calls: [GetUsersByIdsUcDef],
});

/** Та же операция в договоре для других приложений: о людях он не знает. */
export const ExternalGetPolisUcDef = UseCaseDef.define(GET_POLIS);
