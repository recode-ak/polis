import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisPolicy } from '../polis.policy';
import { PolisInputFields, PolisState } from '../polis.state';

export const DescribePolisUcDef = UseCaseDef.define({
  name: 'describePolis',
  label: 'Изменить описание компании',
  description:
    'Записывает новое описание. Действует со дня записи; прежнее остаётся в истории и видно всем.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user'],
  visible: true,
  policy: PolisPolicy.rules.canLead,
  input: actionInput({
    polisId: PolisState.entries.uuid,
    description: PolisInputFields.description,
  }),
  output: v.object({}),
  errors: [PolisErrors.NOT_FOUND, PolisErrors.DESCRIPTION_SAME],
  emits: [],
});
