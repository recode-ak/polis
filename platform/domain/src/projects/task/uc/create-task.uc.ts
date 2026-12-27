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
import { TaskFields, TaskInputFields, TaskState } from '../task.state';

const CREATE_TASK = {
  name: 'createTask',
  label: 'Поставить задачу',
  description:
    'Ставит задачу в «Текущие» полиса или в его открытую цель, goalId, и сразу назначает исполнителя: члена полиса, его участника или себя. Ставит любой член полиса. Срок можно назвать и прошедший, нет — не назван. Id можно дать свой: тогда повтор после обрыва ответит TASK_ID_TAKEN, а второй задачи не появится. Прав руководителю цели её задачи не дают, в проценте и приёмке цели не участвуют, но с открытой её не закрыть. Закрытый полис задач не берёт. Всё видно всем и остаётся в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: TaskArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: TaskPolicy.rules.canCreate,
  rules: [
    TaskRules.rules.idFree,
    ProjectRules.rules.sentByPolisOwner,
    ProjectRules.rules.polisOpen,
    TaskRules.rules.goalNotProject,
    TaskRules.rules.goalIsHere,
    TaskRules.rules.goalOpen,
    TaskRules.rules.assigneeIsHere,
  ],
  input: actionInput({
    taskId: v.pipe(
      v.optional(TaskState.entries.uuid),
      v.description('Id новой задачи от приложения; нет — даст сервер'),
    ),
    polisId: TaskFields.polisId,
    goalId: v.pipe(
      v.optional(TaskFields.goalId),
      v.description('Цель этого полиса; нет — в «Текущие»'),
    ),
    text: TaskInputFields.text,
    due: TaskFields.due,
    assigneeId: TaskFields.assigneeId,
  }),
  output: v.object({ taskId: TaskState.entries.uuid }),
  errors: [
    PolisErrors.NOT_FOUND,
    ProjectErrors.NOT_FOUND,
    TaskErrors.ID_TAKEN,
    PolisErrors.OWNER_APP_OTHER,
    PolisErrors.CLOSED,
    ProjectErrors.HAS_OWN_POLIS,
    TaskErrors.GOAL_ELSEWHERE,
    ProjectErrors.CLOSED,
    TaskErrors.PERSON_NOT_HERE,
  ],
  emits: [TaskEvents.created],
} as const;

export const CreateTaskUcDef = UseCaseDef.define({
  ...CREATE_TASK,
  calls: [GetPolisUcDef, GetParticipantsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalCreateTaskUcDef = UseCaseDef.define(CREATE_TASK);
