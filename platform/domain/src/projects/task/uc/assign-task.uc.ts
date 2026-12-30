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
import {
  onlyOneWay,
  TaskInputFields,
  TaskPeopleInput,
  TaskState,
} from '../task.state';
import { TaskNoticeEvents } from '../task-notice.events';

const ASSIGN_TASK = {
  name: 'assignTask',
  label: 'Поручить задачу другим',
  description:
    'Меняет, кому делать открытую задачу, и говорит почему: assigneeId — назначает исполнителя; personIds — называет новый список, и задача снова ждёт, кто возьмёт. Прежние люди сняты, и тот, кто уже взял, даже если он есть в новом списке; прежние отказы забыты и остаются в истории. Меняет автор, пока он член полиса, или любой организатор; назвать можно члена полиса, его участника и себя. Те же люди — TASK_NOTHING_CHANGED: повтор не снимет взявшего, пока никто из списка не отказался. Причина видна всем и остаётся в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: TaskArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: TaskPolicy.rules.canAssign,
  rules: [
    ProjectRules.rules.byPerson,
    ProjectRules.rules.sentByPolisOwner,
    TaskRules.rules.assigneeIsHere,
  ],
  input: v.pipe(
    actionInput({
      taskId: TaskState.entries.uuid,
      ...TaskPeopleInput,
      reason: TaskInputFields.reason,
    }),
    onlyOneWay(),
  ),
  output: v.object({}),
  errors: [
    TaskErrors.NOT_FOUND,
    TaskErrors.OF_APP,
    PolisErrors.NOT_FOUND,
    ProjectErrors.BY_PERSON_ONLY,
    PolisErrors.OWNER_APP_OTHER,
    TaskErrors.PERSON_NOT_HERE,
    TaskErrors.CLOSED,
    TaskErrors.NOTHING_CHANGED,
  ],
  emits: [TaskEvents.assigned, TaskNoticeEvents.opened],
} as const;

export const AssignTaskUcDef = UseCaseDef.define({
  ...ASSIGN_TASK,
  calls: [GetPolisUcDef, GetParticipantsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalAssignTaskUcDef = UseCaseDef.define(ASSIGN_TASK);
