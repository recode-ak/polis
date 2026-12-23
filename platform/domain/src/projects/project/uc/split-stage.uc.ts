import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import { ProjectPolicy } from '../project.policy';
import { ProjectState, StageFields } from '../project.state';

const FEW_PARTS = 'Нужны хотя бы две части';

export const SplitStageUcDef = UseCaseDef.define({
  name: 'splitStage',
  label: 'Разделить стадию',
  description:
    'Делит стадию, пока она не сдана: прежняя уходит из плана с причиной, на её месте встают части — не начатые, с её первым и нынешним сроком. Другой срок части ставит только перенос. Видно, из чего части и сколько стадий разделили. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать. День последнего хода прежний.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user'],
  visible: true,
  policy: ProjectPolicy.rules.canManage,
  calls: [GetPolisUcDef],
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    stage: StageFields.stage,
    parts: v.pipe(
      v.array(
        actionInput({
          name: StageFields.name,
          result: StageFields.result,
          check: StageFields.check,
        }),
        FEW_PARTS,
      ),
      v.minLength(2, FEW_PARTS),
      v.description('Части по порядку, от двух; срока у части нет'),
    ),
    reason: StageFields.reason,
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
    ProjectErrors.CLOSED,
    ProjectErrors.STAGE_NOT_FOUND,
    ProjectErrors.STAGE_WRONG_STATE,
  ],
  emits: [],
});
