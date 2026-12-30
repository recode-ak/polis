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
import { TaskFields, TaskState } from '../task.state';

const MOVE_TASK = {
  name: 'moveTask',
  label: 'Переместить задачу',
  description:
    'Перемещает открытую задачу в открытую цель того же полиса или в его «Текущие»; в сданную вложенную — нет, её сначала возвращают. Перемещает автор, пока он член полиса, или любой организатор. Id, люди и срок прежние, причины не нужно: откуда и куда — в истории. Она уже там — TASK_NOTHING_CHANGED. В другой полис задачу не перемещают.',
  type: 'command',
  aggregate: TaskArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: TaskPolicy.rules.canMove,
  rules: [
    ProjectRules.rules.byPerson,
    ProjectRules.rules.sentByPolisOwner,
    TaskRules.rules.goalNotProject,
    TaskRules.rules.goalIsHere,
    TaskRules.rules.goalOpen,
    TaskRules.rules.goalNotSubmitted,
  ],
  input: actionInput({
    taskId: TaskState.entries.uuid,
    goalId: v.pipe(
      v.nullable(TaskFields.goalId),
      v.description('Куда: цель того же полиса; null — в «Текущие»'),
    ),
  }),
  output: v.object({}),
  errors: [
    TaskErrors.NOT_FOUND,
    TaskErrors.OF_APP,
    PolisErrors.NOT_FOUND,
    ProjectErrors.NOT_FOUND,
    ProjectErrors.BY_PERSON_ONLY,
    PolisErrors.OWNER_APP_OTHER,
    ProjectErrors.HAS_OWN_POLIS,
    TaskErrors.GOAL_ELSEWHERE,
    ProjectErrors.CLOSED,
    ProjectErrors.GOAL_WRONG_STATE,
    TaskErrors.CLOSED,
    TaskErrors.NOTHING_CHANGED,
  ],
  emits: [TaskEvents.moved],
} as const;

export const MoveTaskUcDef = UseCaseDef.define({
  ...MOVE_TASK,
  calls: [GetPolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalMoveTaskUcDef = UseCaseDef.define(MOVE_TASK);
