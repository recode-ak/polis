import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisPolicy } from '../polis.policy';
import { PolisRules } from '../polis.rules';
import { PolisFields, PolisInputFields, PolisState } from '../polis.state';

export const ExcludeMemberUcDef = UseCaseDef.define({
  name: 'excludeMember',
  label: 'Исключить',
  description:
    'Исключает члена компании вместе с голосом и местом среди организаторов. Руководителя не исключить: сначала передают руководство. Основание, день и автор видны всем и остаются в истории; принять снова можно. Приняли по ошибке — так и напиши в основании.',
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
    PolisErrors.NOT_MEMBER,
  ],
  emits: [PolisEvents.excluded],
});
