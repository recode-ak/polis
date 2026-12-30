import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { ProjectErrors } from '../../project/project.errors';
import { ProjectRules } from '../../project/project.rules';
import { TaskArDef } from '../task.ar';
import { TaskErrors } from '../task.errors';
import { TaskEvents } from '../task.events';
import { TaskPolicy } from '../task.policy';
import { TaskRules } from '../task.rules';
import { TaskInputFields, TaskState } from '../task.state';
import { TaskNoticeEvents } from '../task-notice.events';

const CANCEL_TASK = {
  name: 'cancelTask',
  label: 'Отменить задачу',
  description:
    'Закрывает задачу, которая больше не нужна, и говорит почему. Отменяет автор, пока он член полиса, или любой организатор. Закрытая не открывается: повтор ответит TASK_CLOSED. Причина видна всем и остаётся в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: TaskArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: TaskPolicy.rules.canCancel,
  rules: [ProjectRules.rules.sentByOwnerOrAgent, TaskRules.rules.agentTask],
  input: actionInput({
    taskId: TaskState.entries.uuid,
    reason: TaskInputFields.reason,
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
  emits: [TaskEvents.cancelled, TaskNoticeEvents.settled],
} as const;

export const CancelTaskUcDef = UseCaseDef.define({
  ...CANCEL_TASK,
  calls: [GetPolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalCancelTaskUcDef = UseCaseDef.define(CANCEL_TASK);
