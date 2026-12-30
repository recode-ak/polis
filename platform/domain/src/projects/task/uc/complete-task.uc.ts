import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import {
  GetParticipantsUcDef,
  GetPolisUcDef,
  PolisErrors,
} from '../../../polis/contract';
import { ProjectErrors } from '../../project/project.errors';
import { ProjectRules } from '../../project/project.rules';
import { TaskArDef } from '../task.ar';
import { TaskErrors } from '../task.errors';
import { TaskEvents } from '../task.events';
import { TaskPolicy } from '../task.policy';
import { TaskRules } from '../task.rules';
import { TaskInputFields, TaskState } from '../task.state';
import { TaskNoticeEvents } from '../task-notice.events';

const COMPLETE_TASK = {
  name: 'completeTask',
  label: 'Выполнить задачу',
  description:
    'Закрывает задачу выполненной. Это делает сам исполнитель, пока он член полиса или его участник, или любой организатор — и когда исполнитель ушёл; кто отметил, видно, исполнитель остаётся прежним. Задачу агента, где людей нет, отмечает ещё и её автор. Ту, что ждёт, кто возьмёт, отмечает только организатор, и исполнителя у неё так и не будет: важно, кто делал, — сначала takeTask или assignTask. Проверять и принимать задачу никому не нужно. В words закрывший может сказать, что сделал: слова видны всем, он один их исправит и сотрёт — sayTaskWords, eraseTaskWords. Закрытая не открывается: повтор ответит TASK_CLOSED.',
  type: 'command',
  aggregate: TaskArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: TaskPolicy.rules.canComplete,
  rules: [
    ProjectRules.rules.sentByOwnerOrAgent,
    TaskRules.rules.agentCompletes,
  ],
  input: actionInput({
    taskId: TaskState.entries.uuid,
    words: v.pipe(
      v.optional(TaskInputFields.words),
      v.description(
        'Что сделано, до 4000 знаков; нет — закрыта без слов, сказать можно потом',
      ),
    ),
  }),
  output: v.object({}),
  errors: [
    TaskErrors.NOT_FOUND,
    TaskErrors.OF_APP,
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    ProjectErrors.BY_PERSON_ONLY,
    TaskErrors.CLOSED,
  ],
  emits: [TaskEvents.completed, TaskNoticeEvents.settled],
} as const;

export const CompleteTaskUcDef = UseCaseDef.define({
  ...COMPLETE_TASK,
  calls: [GetPolisUcDef, GetParticipantsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalCompleteTaskUcDef = UseCaseDef.define(COMPLETE_TASK);
