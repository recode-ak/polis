import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import { ProjectPolicy } from '../project.policy';
import { ProjectState, StageFields, StageInputFields } from '../project.state';

export const SubmitStageUcDef = UseCaseDef.define({
  name: 'submitStage',
  label: 'Сдать стадию',
  description:
    'Сдаёт стадию на приёмку: что готово и где посмотреть. Сдана — ещё не принята: принимает руководитель. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user'],
  visible: true,
  policy: ProjectPolicy.rules.canManage,
  calls: [GetPolisUcDef],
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
    ProjectErrors.CLOSED,
    ProjectErrors.STAGE_NOT_FOUND,
    ProjectErrors.STAGE_WRONG_STATE,
  ],
  emits: [],
});
