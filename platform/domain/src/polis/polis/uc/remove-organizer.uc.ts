import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisPolicy } from '../polis.policy';
import { PolisRules } from '../polis.rules';
import { PolisFields, PolisInputFields, PolisState } from '../polis.state';

export const RemoveOrganizerUcDef = UseCaseDef.define({
  name: 'removeOrganizer',
  label: 'Вывести из организаторов',
  description:
    'Выводит человека из организаторов, можно и себя; членом и с голосом он остаётся, взять снова можно. Руководителя не вывести: сначала передают руководство. Основание, день и автор видны всем и остаются в истории.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: PolisPolicy.rules.canOrganize,
  rules: [PolisRules.rules.sentByOwner],
  input: actionInput({
    polisId: PolisState.entries.uuid,
    personId: PolisFields.personId,
    basis: PolisInputFields.basis,
  }),
  output: v.object({}),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    PolisErrors.CLOSED,
    PolisErrors.LEADER_PROTECTED,
    PolisErrors.ORGANIZER_ABSENT,
  ],
  emits: [PolisEvents.organizerRemoved],
});
