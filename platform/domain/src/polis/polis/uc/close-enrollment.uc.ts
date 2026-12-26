import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisPolicy } from '../polis.policy';
import { PolisRules } from '../polis.rules';
import { PolisState } from '../polis.state';

export const CloseEnrollmentUcDef = UseCaseDef.define({
  name: 'closeEnrollment',
  label: 'Закрыть набор',
  description:
    'Сами больше не вступают, добавляет организатор или приложение-хозяин; нынешние участники остаются. Видно всем и остаётся в истории.',
  type: 'command',
  aggregate: PolisArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: PolisPolicy.rules.canOrganize,
  rules: [PolisRules.rules.sentByOwner],
  input: actionInput({
    polisId: PolisState.entries.uuid,
  }),
  output: v.object({}),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    PolisErrors.CLOSED,
    PolisErrors.ENROLLMENT_CLOSED,
  ],
  emits: [PolisEvents.enrollmentClosed],
});
