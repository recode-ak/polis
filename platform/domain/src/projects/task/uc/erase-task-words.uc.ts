import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ProjectErrors } from '../../project/project.errors';
import { ProjectRules } from '../../project/project.rules';
import { TaskArDef } from '../task.ar';
import { TaskErrors } from '../task.errors';
import { TaskPolicy } from '../task.policy';
import { TaskState } from '../task.state';

const ERASE_TASK_WORDS = {
  name: 'eraseTaskWords',
  label: 'Стереть слова о сделанном',
  description:
    'Стирает слова о сделанном в выполненной задаче вместе с прежними редакциями: остаётся только, когда стёрли. Может только тот, кто задачу закрыл, — и после выхода из полиса, и в закрытом полисе, и из любого приложения. Сама задача, кто и когда её закрыл — прежние. Слов нет или уже стёрты — успех, ничего не меняется. Сказать заново — sayTaskWords. В снимках данных слова живут, пока снимки не сменятся.',
  type: 'command',
  aggregate: TaskArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: TaskPolicy.rules.canReword,
  rules: [ProjectRules.rules.byPerson],
  input: actionInput({ taskId: TaskState.entries.uuid }),
  output: v.object({}),
  errors: [
    TaskErrors.NOT_FOUND,
    ProjectErrors.BY_PERSON_ONLY,
    TaskErrors.NOT_DONE,
  ],
  emits: [],
} as const;

/** День стирания — часы. */
export const EraseTaskWordsUcDef = UseCaseDef.define(ERASE_TASK_WORDS);

/** Та же операция в договоре для других приложений. */
export const ExternalEraseTaskWordsUcDef = UseCaseDef.define(ERASE_TASK_WORDS);
