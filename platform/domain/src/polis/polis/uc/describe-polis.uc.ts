import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisPolicy } from '../polis.policy';
import { PolisRules } from '../polis.rules';
import { PolisInputFields, PolisState } from '../polis.state';

export const DescribePolisUcDef = UseCaseDef.define({
  name: 'describePolis',
  label: 'Изменить описание компании',
  description:
    'Записывает новое описание. Действует со дня записи; прежнее, день и автор остаются в истории и видны всем.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: PolisPolicy.rules.canOrganize,
  rules: [PolisRules.rules.sentByOwner],
  input: actionInput({
    polisId: PolisState.entries.uuid,
    description: PolisInputFields.description,
  }),
  output: v.object({}),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    PolisErrors.CLOSED,
    PolisErrors.DESCRIPTION_SAME,
  ],
  emits: [PolisEvents.described],
});
