import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { ParticipationFields } from '../participation';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import {
  PolisClosed,
  PolisFields,
  PolisKindText,
  PolisState,
} from '../polis.state';

/** Открыто всем, и гостю. */
const LIST_PERSON_PARTICIPATIONS = {
  name: 'listPersonParticipations',
  label: 'Участия человека',
  description:
    'Во всех полисах, где человек участник или был им: полис, периоды с днями и причинами, итог — те же, что в getParticipants. Закрытые полисы — тоже. Порядок — по дню записи первого прихода, давние первыми, в один миг — по polisId. Где он только член или руководитель, того здесь нет. Нигде не участвовал или человек неизвестен — пустой список.',
  type: 'query',
  aggregate: PolisArDef,
  callers: ['guest', 'user', 'system'],
  visible: true,
  policy: allowAll,
  input: actionInput({
    personId: F.uuid('человека'),
    parentId: v.pipe(
      v.optional(F.uuid('полиса, внутри которого искать')),
      v.description(
        'Только полисы, что стоят прямо в этом, без него самого и без вложенных глубже; нет — все',
      ),
    ),
  }),
  output: v.array(
    v.object({
      polis: v.pipe(
        v.object({
          polisId: PolisState.entries.uuid,
          name: PolisFields.name,
          kind: PolisKindText,
          parentId: v.pipe(
            v.optional(F.uuid('полиса, внутри которого стоит')),
            v.description('Внутри кого стоит; нет — стоит сам'),
          ),
          closed: PolisClosed,
        }),
        v.description('Полис, где он участник или был им'),
      ),
      ...ParticipationFields,
    }),
  ),
  errors: [PolisErrors.NOT_FOUND],
} as const;

export const ListPersonParticipationsUcDef = UseCaseDef.define({
  ...LIST_PERSON_PARTICIPATIONS,
  calls: [GetUsersByIdsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalListPersonParticipationsUcDef = UseCaseDef.define(
  LIST_PERSON_PARTICIPATIONS,
);
