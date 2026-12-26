import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisPolicy } from '../polis.policy';
import { PolisFields, PolisInputFields, PolisState } from '../polis.state';

export const SetOutcomeUcDef = UseCaseDef.define({
  name: 'setOutcome',
  label: 'Назвать итог',
  description:
    'Чем участие кончилось — словами приложения. Итог у человека один: новый встаёт вместо прежнего, прежний остаётся в истории с днём и автором. Назвать можно и ушедшему; участия итог не заканчивает. Причина — по желанию.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: PolisPolicy.rules.canOrganize,
  input: actionInput({
    polisId: PolisState.entries.uuid,
    personId: PolisFields.personId,
    outcome: PolisInputFields.outcome,
    basis: v.optional(PolisInputFields.basis),
  }),
  output: v.object({}),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.NOT_PARTICIPANT,
    PolisErrors.OUTCOME_SAME,
  ],
  emits: [PolisEvents.outcomeSet],
});
