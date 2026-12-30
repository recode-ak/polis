import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import { ProjectEvents } from '../project.events';
import { ProjectPolicy } from '../project.policy';
import { ProjectRules } from '../project.rules';
import { ProjectState } from '../project.state';

const START_GOAL = {
  name: 'startGoal',
  label: 'Начать вложенную цель',
  description:
    'Отмечает, что вложенную цель взяли в работу; идти могут несколько сразу. Внешняя от этого не начинается. Приложение, которое ведёт полис, может и само, без человека: автором в истории будет оно; сдаёт и принимает человек. День и автор видны всем и остаются в истории.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canManage,
  rules: [ProjectRules.rules.sentByOwnerOrAgent, ProjectRules.rules.goalNested],
  input: actionInput({
    projectId: ProjectState.entries.uuid,
  }),
  output: v.object({}),
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    ProjectErrors.NOT_NESTED,
    ProjectErrors.CLOSED,
    ProjectErrors.GOAL_WRONG_STATE,
  ],
  emits: [ProjectEvents.goalStarted],
} as const;

export const StartGoalUcDef = UseCaseDef.define({
  ...START_GOAL,
  calls: [GetPolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalStartGoalUcDef = UseCaseDef.define(START_GOAL);
