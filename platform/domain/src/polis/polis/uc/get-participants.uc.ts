import { actionInput, PersonVo } from '@polis/kernel';
import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { ParticipationFields } from '../participation';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisState } from '../polis.state';

/** Открыто всем, и гостю. */
const GET_PARTICIPANTS = {
  name: 'getParticipants',
  label: 'Участники полиса',
  description:
    'Все участники полиса, и ушедшие, в порядке первого прихода: периоды с днями и причинами, как пришёл и как закончил, итог с днём и автором. Последний период без `gone` — человек участник сейчас. Прежние итоги и кто записал каждую перемену — в истории полиса. Членов здесь нет, кроме тех, кто был участником раньше.',
  type: 'query',
  aggregate: PolisArDef,
  callers: ['guest', 'user', 'system'],
  visible: true,
  policy: allowAll,
  input: actionInput({ polisId: PolisState.entries.uuid }),
  output: v.object({
    participants: v.pipe(
      v.array(
        v.object({
          person: PersonVo,
          ...ParticipationFields,
        }),
      ),
      v.description('Участники, и ушедшие; пусто — никого не было'),
    ),
  }),
  errors: [PolisErrors.NOT_FOUND],
} as const;

export const GetParticipantsUcDef = UseCaseDef.define({
  ...GET_PARTICIPANTS,
  calls: [GetUsersByIdsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalGetParticipantsUcDef = UseCaseDef.define(GET_PARTICIPANTS);
