import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisPolicy } from '../polis.policy';
import { PolisInputFields, PolisState } from '../polis.state';

/** Выходит вызывающий: назвать другого нельзя — такого поля нет. */
export const LeavePolisUcDef = UseCaseDef.define({
  name: 'leavePolis',
  label: 'Выйти из компании',
  description:
    'Вызывающий выходит сам, согласие не нужно; причина — по желанию. Уходит и голос, и место среди организаторов. Руководитель сначала передаёт руководство другому организатору. Имя, даты и основания остаются в истории и видны всем.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: PolisPolicy.rules.canLeave,
  input: actionInput({
    polisId: PolisState.entries.uuid,
    basis: v.optional(PolisInputFields.basis),
  }),
  output: v.object({}),
  errors: [PolisErrors.NOT_FOUND, PolisErrors.LEADER_CANNOT_LEAVE],
  emits: [PolisEvents.left],
});
