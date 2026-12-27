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

const FEW_PARTS = 'Нужны хотя бы две части';
const MAX_PARTS = 20;
const MANY_PARTS = `Частей слишком много: можно до ${MAX_PARTS}`;

const SPLIT_STAGE = {
  name: 'splitStage',
  label: 'Разделить стадию',
  description:
    'Делит стадию, пока она не сдана: прежняя уходит из плана с причиной, на её месте встают части — не начатые, с её первым и нынешним сроком. Другой срок части ставит только перенос. Видно, из чего части и сколько стадий разделили. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать. День последнего хода прежний.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canManage,
  rules: [ProjectRules.rules.sentByPolisOwner],
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    stage: StageFields.stage,
    parts: v.pipe(
      v.array(
        actionInput({
          name: StageInputFields.name,
          result: StageInputFields.result,
          check: StageInputFields.check,
        }),
        FEW_PARTS,
      ),
      v.minLength(2, FEW_PARTS),
      v.maxLength(MAX_PARTS, MANY_PARTS),
      v.description(
        `Части по порядку, от 2 до ${MAX_PARTS}; срока у части нет`,
      ),
    ),
    reason: StageInputFields.reason,
  }),
  output: v.object({
    stages: v.pipe(
      v.array(StageFields.stage),
      v.description('Номера частей по порядку'),
    ),
  }),
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    ProjectErrors.CLOSED,
    ProjectErrors.STAGE_NOT_FOUND,
    ProjectErrors.STAGE_WRONG_STATE,
  ],
  emits: [ProjectEvents.stageSplit, ProjectEvents.stageAdded],
} as const;

export const SplitStageUcDef = UseCaseDef.define({
  ...SPLIT_STAGE,
  calls: [GetPolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalSplitStageUcDef = UseCaseDef.define(SPLIT_STAGE);
