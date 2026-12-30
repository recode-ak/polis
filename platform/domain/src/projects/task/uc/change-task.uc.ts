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
import { TaskFields, TaskInputFields, TaskState } from '../task.state';

const CHANGE_TASK = {
  name: 'changeTask',
  label: 'Исправить задачу',
  description:
    'Меняет у открытой задачи, что сделать, и срок; чего не назвали, то прежнее, due: null — снять срок. Меняет автор, пока он член полиса, или любой организатор. Люди, цель и id прежние; причины не нужно: что было — в истории. Ничего нового — TASK_NOTHING_CHANGED. Всё видно всем и остаётся в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: TaskArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: TaskPolicy.rules.canChange,
  rules: [ProjectRules.rules.sentByOwnerOrAgent, TaskRules.rules.agentTask],
  input: actionInput({
    taskId: TaskState.entries.uuid,
    text: v.pipe(
      v.optional(TaskInputFields.text),
      v.description('Что сделать, одной строкой; нет — прежнее'),
    ),
    due: TaskFields.newDue,
  }),
  output: v.object({}),
  errors: [
    TaskErrors.NOT_FOUND,
    TaskErrors.OF_APP,
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    ProjectErrors.BY_PERSON_ONLY,
    TaskErrors.CLOSED,
    TaskErrors.NOTHING_CHANGED,
  ],
  emits: [TaskEvents.changed],
} as const;

export const ChangeTaskUcDef = UseCaseDef.define({
  ...CHANGE_TASK,
  calls: [GetPolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalChangeTaskUcDef = UseCaseDef.define(CHANGE_TASK);
