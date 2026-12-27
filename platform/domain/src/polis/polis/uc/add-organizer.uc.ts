import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisPolicy } from '../polis.policy';
import { PolisRules } from '../polis.rules';
import { PolisFields, PolisInputFields, PolisState } from '../polis.state';

export const AddOrganizerUcDef = UseCaseDef.define({
  name: 'addOrganizer',
  label: 'Взять в организаторы',
  description:
    'Берёт члена компании с голосом в организаторы: он ведёт компанию наравне с руководителем — людей, тексты, проекты — и может сменить самого руководителя. Члену без голоса сначала дают голос. Действует со дня записи. Основание, день и автор видны всем и остаются в истории.',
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
    PolisErrors.NOT_MEMBER,
    PolisErrors.ORGANIZER_ALREADY,
    PolisErrors.ORGANIZER_NEEDS_VOICE,
  ],
  emits: [PolisEvents.organizerAdded],
});
