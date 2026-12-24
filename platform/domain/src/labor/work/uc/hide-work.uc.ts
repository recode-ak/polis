import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { EraseWordsUcDef, SessionErrors } from '../../../artifacts/contract';
import { WorkArDef } from '../work.ar';
import { WorkErrors } from '../work.errors';
import { WorkPolicy } from '../work.policy';
import { WorkSummaryFields } from '../work-fields';

export const HideWorkUcDef = UseCaseDef.define({
  name: 'hideWork',
  label: 'Скрыть запись',
  description:
    'Стирает слова записи — тему, что изменилось, что мешает, подробности — и слова этой работы в сохранённой сессии. Вернуть нельзя: текста больше нет. Остаются время, кто работал, что было вырезано и день скрытия — их видят все, в сводке проекта скрытое названо отдельно. Скрывает только тот, чья это работа. Второй раз ничего не меняет.',
  type: 'command',
  aggregate: WorkArDef,
  callers: ['user'],
  visible: true,
  policy: WorkPolicy.rules.canHide,
  calls: [EraseWordsUcDef],
  input: actionInput({ workId: WorkSummaryFields.workId }),
  output: v.object({}),
  errors: [WorkErrors.NOT_FOUND, SessionErrors.CHUNK_NOT_FOUND],
  emits: [],
});
