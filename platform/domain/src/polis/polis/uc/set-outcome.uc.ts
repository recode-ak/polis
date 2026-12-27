import { actionInput, ImportedInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisPolicy } from '../polis.policy';
import { PolisRules } from '../polis.rules';
import { PolisFields, PolisInputFields, PolisState } from '../polis.state';

export const SetOutcomeUcDef = UseCaseDef.define({
  name: 'setOutcome',
  label: 'Назвать итог',
  description:
    'Чем участие кончилось — словами приложения. Итог у человека один: новый встаёт вместо прежнего, прежний остаётся в истории с днём и автором. Назвать можно и ушедшему; участия итог не заканчивает. Причина — по желанию. Человека за вызовом нет — это может приложение, которое ведёт полис, и только с причиной; автор записи — оно. Прошлое переносят с happened, и причина тогда не нужна.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: PolisPolicy.rules.canOrganize,
  rules: [PolisRules.rules.sentByOwner, PolisRules.rules.ownerNamed],
  input: actionInput({
    polisId: PolisState.entries.uuid,
    personId: PolisFields.personId,
    outcome: PolisInputFields.outcome,
    basis: v.optional(PolisInputFields.basis),
    happened: v.optional(ImportedInput),
  }),
  output: v.object({}),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    PolisErrors.OWNER_APP_ABSENT,
    PolisErrors.BASIS_REQUIRED,
    PolisErrors.NOT_PARTICIPANT,
    PolisErrors.OUTCOME_SAME,
  ],
  emits: [PolisEvents.outcomeSet],
});
