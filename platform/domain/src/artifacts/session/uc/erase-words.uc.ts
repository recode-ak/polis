import { actionInput } from '@polis/kernel';
import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { SessionArDef } from '../session.ar';
import { SessionErrors } from '../session.errors';
import { WorkFields } from '../session.state';

/** Только системе: право автора проверил «Труд». */
export const EraseWordsUcDef = UseCaseDef.define({
  name: 'eraseWords',
  label: 'Стереть слова куска',
  description:
    'Стирает из сохранённой сессии слова одного куска: реплики, ответы агента и что о нём сказала модель. Вернуть нельзя. Время ходов, их источник и счёт вырезанного остаются, другие куски — тоже. Второй раз ничего не меняет.',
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
