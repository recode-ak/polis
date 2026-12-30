import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { ProjectErrors } from '../../project/project.errors';
import { ProjectEvents } from '../../project/project.events';
import { ProjectPolicy } from '../../project/project.policy';
import { ProjectRules } from '../../project/project.rules';
import {
  ProjectFields,
  ProjectInputFields,
  ProjectState,
} from '../../project/project.state';
import { TaskArDef } from '../task.ar';
import { TaskErrors } from '../task.errors';
import { TaskEvents } from '../task.events';
import { TaskRules } from '../task.rules';
import { TaskState } from '../task.state';
import { TaskNoticeEvents } from '../task-notice.events';

const TURN_INTO_GOAL = {
  name: 'turnIntoGoal',
  label: 'Сделать задачу целью',
  description:
    'Поручение выросло: из открытой задачи в «Текущих», и ждущей, делает цель в «Текущих» того же полиса. Делает организатор: он заводит цели; автор задачи без этого права её отменяет или просит организатора. Задача закрывается, became, и её projectId — id цели; исполнитель и список остаются в ней. Имя не названо — текст задачи, срок не назван — срок задачи. Имена дел в полисе не повторяются, и закрытых: занято — отказ, задача открыта, назови другое. Сначала записывается задача, потом цель; оборвалось между ними — getTask называет id, getProject отвечает PROJECT_NOT_FOUND, а повтор, и с другим name, пока полис открыт, заводит цель с этим же id. Цель уже есть — повтор отвечает TASK_CLOSED с её projectId, второй цели не появляется. Всё видно всем и остаётся в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: TaskArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canOrganize,
  // `canGrow` раньше правил цели: повтор должен услышать о ней самой, а не о
  // занятом ею имени.
  rules: [
    ProjectRules.rules.byPerson,
    ProjectRules.rules.sentByPolisOwner,
    TaskRules.rules.canGrow,
    TaskRules.rules.notInGoal,
    ProjectRules.rules.polisOpen,
    ProjectRules.rules.managerIsMember,
    ProjectRules.rules.nameFree,
  ],
  input: actionInput({
    taskId: TaskState.entries.uuid,
    name: v.pipe(
      v.optional(ProjectInputFields.name),
      v.description('Имя цели; нет — текст задачи'),
    ),
    result: ProjectInputFields.result,
    managerId: ProjectFields.managerId,
    due: v.pipe(
      ProjectFields.newDue,
      v.description('Срок цели; нет — срок задачи, null — без срока'),
    ),
  }),
  output: v.object({ projectId: ProjectState.entries.uuid }),
  errors: [
    TaskErrors.NOT_FOUND,
    TaskErrors.OF_APP,
    PolisErrors.NOT_FOUND,
    ProjectErrors.BY_PERSON_ONLY,
    PolisErrors.OWNER_APP_OTHER,
    TaskErrors.CLOSED,
    TaskErrors.INSIDE_GOAL,
    PolisErrors.CLOSED,
    ProjectErrors.MANAGER_NOT_MEMBER,
    ProjectErrors.NAME_TAKEN,
  ],
  emits: [TaskEvents.became, ProjectEvents.created, TaskNoticeEvents.settled],
} as const;

export const TurnIntoGoalUcDef = UseCaseDef.define({
  ...TURN_INTO_GOAL,
  calls: [GetPolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalTurnIntoGoalUcDef = UseCaseDef.define(TURN_INTO_GOAL);
