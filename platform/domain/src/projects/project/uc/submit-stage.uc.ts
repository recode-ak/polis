import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import { ProjectEvents } from '../project.events';
import { ProjectPolicy } from '../project.policy';
import { ProjectRules } from '../project.rules';
import { ProjectState, StageFields, StageInputFields } from '../project.state';
import { ProjectNoticeEvents } from '../project-notice.events';

const SUBMIT_STAGE = {
  name: 'submitStage',
  label: 'Сдать стадию',
  description:
    'Сдаёт стадию на приёмку: что готово и где посмотреть. Сдана — ещё не принята: принимает названный принимающий, а не назван — организатор управляющего полиса. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canManage,
  rules: [ProjectRules.rules.sentByPolisOwner],
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    stage: StageFields.stage,
    ready: StageInputFields.ready,
    where: StageInputFields.where,
  }),
  output: v.object({}),
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    ProjectErrors.CLOSED,
    ProjectErrors.STAGE_NOT_FOUND,
    ProjectErrors.STAGE_WRONG_STATE,
  ],
  emits: [ProjectEvents.stageSubmitted, ProjectNoticeEvents.stageAwaits],
} as const;

export const SubmitStageUcDef = UseCaseDef.define({
  ...SUBMIT_STAGE,
  calls: [GetPolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalSubmitStageUcDef = UseCaseDef.define(SUBMIT_STAGE);
