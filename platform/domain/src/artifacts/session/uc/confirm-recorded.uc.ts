import { actionInput } from '@polis/kernel';
import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { SessionArDef } from '../session.ar';
import { SessionErrors } from '../session.errors';
import { WorkFields } from '../session.state';

/** Только системе: подтверждает «Труд», когда запись уже у него. */
export const ConfirmRecordedUcDef = UseCaseDef.define({
  name: 'confirmRecorded',
  label: 'Подтвердить запись',
  description:
    'Кусок записан в «Труд» — больше его не отдавать, пока не поправится время его ходов. Звать после записи: подтверждённое раньше потерялось бы. Второй раз ничего не меняет.',
  type: 'command',
  aggregate: SessionArDef,
  callers: ['system'],
  policy: allowAll,
  input: actionInput({
    sessionId: WorkFields.sessionId,
    workId: WorkFields.workId,
  }),
  output: v.object({}),
  errors: [SessionErrors.CHUNK_NOT_FOUND],
  emits: [],
});
