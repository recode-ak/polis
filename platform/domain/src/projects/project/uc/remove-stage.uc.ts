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

const REMOVE_STAGE = {
  name: 'removeStage',
  label: 'Убрать стадию',
  description:
    'Убирает стадию из плана, пока она не сдана; сданную сначала возвращают, принятую не убрать. Причина обязательна. Убранная остаётся видна отдельным списком с автором, днём и причиной, их число — рядом с «принято». Номер другой стадии не достанется. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать. День последнего хода прежний.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canManage,
  rules: [ProjectRules.rules.sentByPolisOwner],
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    stage: StageFields.stage,
    reason: StageInputFields.reason,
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
  emits: [ProjectEvents.stageRemoved],
} as const;

export const RemoveStageUcDef = UseCaseDef.define({
  ...REMOVE_STAGE,
  calls: [GetPolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalRemoveStageUcDef = UseCaseDef.define(REMOVE_STAGE);
