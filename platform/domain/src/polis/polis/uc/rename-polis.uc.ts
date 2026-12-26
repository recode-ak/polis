import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisPolicy } from '../polis.policy';
import { PolisRules } from '../polis.rules';
import { PolisInputFields, PolisState } from '../polis.state';

export const RenamePolisUcDef = UseCaseDef.define({
  name: 'renamePolis',
  label: 'Сменить имя компании',
  description:
    'Даёт компании новое имя. Прежнее остаётся за ней: сосед — другая компания, а у полиса внутри — другой полис того же родителя — его не возьмёт, а сама она может вернуть. Прежнее имя, день и автор видны всем в истории.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: PolisPolicy.rules.canOrganize,
  rules: [PolisRules.rules.sentByOwner, PolisRules.rules.nameFree],
  input: actionInput({
    polisId: PolisState.entries.uuid,
    name: PolisInputFields.name,
  }),
  output: v.object({}),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    PolisErrors.CLOSED,
    PolisErrors.NAME_TAKEN,
    PolisErrors.NAME_SAME,
  ],
  emits: [PolisEvents.renamed],
});
