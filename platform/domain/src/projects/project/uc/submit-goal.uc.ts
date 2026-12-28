import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import { ProjectEvents } from '../project.events';
import { ProjectPolicy } from '../project.policy';
import { ProjectRules } from '../project.rules';
import { ProjectState, StageInputFields } from '../project.state';
import { ProjectNoticeEvents } from '../project-notice.events';

const SUBMIT_GOAL = {
  name: 'submitGoal',
  label: 'Сдать вложенную цель',
  description:
    'Сдаёт вложенную цель на приёмку: что готово и где посмотреть. Внутри всё должно быть закрыто — и цели, и задачи. Сдана — ещё не принята: решает её принимающий, нет — принимающий внешней, нет — руководитель внешней. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canManage,
  rules: [
    ProjectRules.rules.sentByPolisOwner,
    ProjectRules.rules.goalNested,
    ProjectRules.rules.insideClosed,
  ],
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    ready: StageInputFields.ready,
    where: StageInputFields.where,
  }),
  output: v.object({}),
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    ProjectErrors.NOT_NESTED,
    ProjectErrors.INSIDE_OPEN,
    ProjectErrors.CLOSED,
    ProjectErrors.GOAL_WRONG_STATE,
  ],
  emits: [ProjectEvents.goalSubmitted, ProjectNoticeEvents.nestedAwaits],
} as const;

export const SubmitGoalUcDef = UseCaseDef.define({
  ...SUBMIT_GOAL,
  calls: [GetPolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalSubmitGoalUcDef = UseCaseDef.define(SUBMIT_GOAL);
