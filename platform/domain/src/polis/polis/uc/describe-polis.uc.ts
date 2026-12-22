import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisPolicy } from '../polis.policy';
import { PolisFields, PolisState } from '../polis.state';

export const DescribePolisUcDef = UseCaseDef.define({
  name: 'describePolis',
  label: 'Изменить описание компании',
  description:
    'Записывает новое описание вместо прежнего: прежнего не остаётся ни в компании, ни в её истории.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user'],
  visible: true,
  policy: PolisPolicy.rules.canLead,
  input: actionInput({
    polisId: PolisState.entries.uuid,
    description: PolisFields.description,
  }),
  output: v.object({}),
  errors: [PolisErrors.NOT_FOUND, PolisErrors.DESCRIPTION_SAME],
  emits: [],
});
