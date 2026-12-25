import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisPolicy } from '../polis.policy';
import { PolisRules } from '../polis.rules';
import { PolisInputFields, PolisState } from '../polis.state';

export const RenamePolisUcDef = UseCaseDef.define({
  name: 'renamePolis',
  label: 'Сменить имя компании',
  description:
    'Даёт компании новое имя. Прежнее видно всем в истории и остаётся за компанией: другая его не возьмёт, а сама она может вернуть.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user'],
  visible: true,
  policy: PolisPolicy.rules.canLead,
  rules: [PolisRules.rules.nameFree],
  input: actionInput({
    polisId: PolisState.entries.uuid,
    name: PolisInputFields.name,
  }),
  output: v.object({}),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.NAME_TAKEN,
    PolisErrors.NAME_SAME,
  ],
  emits: [],
});
