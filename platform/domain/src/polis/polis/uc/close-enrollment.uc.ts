import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisPolicy } from '../polis.policy';
import { PolisState } from '../polis.state';

export const CloseEnrollmentUcDef = UseCaseDef.define({
  name: 'closeEnrollment',
  label: 'Закрыть набор',
  description:
    'Сами больше не вступают, добавляет организатор; нынешние участники остаются. Видно всем и остаётся в истории.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: PolisPolicy.rules.canOrganize,
  input: actionInput({
    polisId: PolisState.entries.uuid,
  }),
  output: v.object({}),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.CLOSED,
    PolisErrors.ENROLLMENT_CLOSED,
  ],
  emits: [PolisEvents.enrollmentClosed],
});
