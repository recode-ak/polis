import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisPolicy } from '../polis.policy';
import { PolisRules } from '../polis.rules';
import { PolisFields, PolisState } from '../polis.state';

/** Вступает вызывающий: назвать другого нельзя — такого поля нет. */
export const JoinPolisUcDef = UseCaseDef.define({
  name: 'joinPolis',
  label: 'Вступить в участники',
  description:
    'Вызывающий сам становится участником: без голоса и прав организатора, членом — нет. Набор должен быть открыт. Ушедший вступает снова, это новый период. Имя и день видны всем и остаются в истории.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: PolisPolicy.rules.isPerson,
  rules: [PolisRules.rules.sentByOwner],
  input: actionInput({
    polisId: PolisState.entries.uuid,
    periodId: v.pipe(
      v.optional(PolisFields.periodId),
      v.description(
        'Id нового периода от приложения: повтор с ним второй записи не сделает; нет — даст polis',
      ),
    ),
  }),
  output: v.object({ periodId: PolisFields.periodId }),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    PolisErrors.CLOSED,
    PolisErrors.PERIOD_ID_TAKEN,
    PolisErrors.ALREADY_MEMBER,
    PolisErrors.ALREADY_PARTICIPANT,
    PolisErrors.ENROLLMENT_CLOSED,
  ],
  emits: [PolisEvents.participantJoined],
});
