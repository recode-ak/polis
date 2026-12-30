import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ProjectErrors } from '../../project/project.errors';
import { ProjectRules } from '../../project/project.rules';
import { TaskArDef } from '../task.ar';
import { TaskErrors } from '../task.errors';
import { TaskPolicy } from '../task.policy';
import { TaskInputFields, TaskState } from '../task.state';

const SAY_TASK_WORDS = {
  name: 'sayTaskWords',
  label: 'Сказать, что сделано',
  description:
    'Говорит или исправляет слова о сделанном в выполненной задаче — в той, что закрыли без слов, и после стирания тоже. Может только тот, кто её закрыл: закрыл организатор за исполнителя — слова его; и после выхода из полиса, и в закрытом полисе, и из любого приложения. Прежние слова остаются видны рядом с новыми, а стёртые не возвращаются. Слова видны всем, секретов и чужих тайн не писать; передумал — eraseTaskWords. В истории задачи ни слов, ни их правки нет. Причин отказа и отмены это не касается: их не исправить.',
  type: 'command',
  aggregate: TaskArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: TaskPolicy.rules.canReword,
  rules: [ProjectRules.rules.byPerson],
  input: actionInput({
    taskId: TaskState.entries.uuid,
    text: v.pipe(
      TaskInputFields.words,
      v.description('Что сделано, до 4000 знаков'),
    ),
  }),
  output: v.object({}),
  errors: [
    TaskErrors.NOT_FOUND,
    ProjectErrors.BY_PERSON_ONLY,
    TaskErrors.NOT_DONE,
    TaskErrors.NOTHING_CHANGED,
  ],
  emits: [],
} as const;

/** День слов — часы. */
export const SayTaskWordsUcDef = UseCaseDef.define(SAY_TASK_WORDS);

/** Та же операция в договоре для других приложений. */
export const ExternalSayTaskWordsUcDef = UseCaseDef.define(SAY_TASK_WORDS);
