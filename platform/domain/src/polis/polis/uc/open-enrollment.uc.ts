import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { PolisArDef } from '../polis.ar';
import { PolisErrors } from '../polis.errors';
import { PolisEvents } from '../polis.events';
import { PolisPolicy } from '../polis.policy';
import { PolisState } from '../polis.state';

export const OpenEnrollmentUcDef = UseCaseDef.define({
  name: 'openEnrollment',
  label: 'Открыть набор',
  description:
    'Пока набор открыт, любой человек вступает в участники сам. У нового полиса набор закрыт. Видно всем и остаётся в истории.',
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
    PolisErrors.ENROLLMENT_OPEN,
  ],
  emits: [PolisEvents.enrollmentOpened],
});
