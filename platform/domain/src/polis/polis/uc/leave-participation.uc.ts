import { actionInput, LateInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisPolicy } from '../polis.policy';
import { PolisRules } from '../polis.rules';
import { PolisFields, PolisInputFields, PolisState } from '../polis.state';

/** Уходит вызывающий: назвать другого нельзя — такого поля нет. */
export const LeaveParticipationUcDef = UseCaseDef.define({
  name: 'leaveParticipation',
  label: 'Уйти из участников',
  description:
    'Вызывающий уходит сам, согласие не нужно; причина — по желанию. Уходят из любого приложения, но день, если запись опоздала, — happened — принимают только от хозяина. Имя, дни и причина остаются в истории и видны всем, итог — тоже.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: PolisPolicy.rules.isPerson,
  rules: [PolisRules.rules.datedByOwner, PolisRules.rules.ownerNamed],
  input: actionInput({
    polisId: PolisState.entries.uuid,
    periodId: v.pipe(
      v.optional(PolisFields.periodId),
      v.description(
        'Какой период закончить: запоздавший повтор не тронет новый; нет — тот, что идёт',
      ),
    ),
    basis: v.optional(PolisInputFields.basis),
    happened: v.optional(LateInput),
  }),
  output: v.object({}),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    PolisErrors.OWNER_APP_ABSENT,
    PolisErrors.NOT_PARTICIPANT,
    PolisErrors.PERIOD_ENDED,
    PolisErrors.PERIOD_NOT_FOUND,
    PolisErrors.PERIOD_DAY_EARLY,
  ],
  emits: [PolisEvents.participantLeft],
});
