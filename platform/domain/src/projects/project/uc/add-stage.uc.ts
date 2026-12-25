import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import { ProjectPolicy } from '../project.policy';
import { ProjectState, StageFields, StageInputFields } from '../project.state';

export const AddStageUcDef = UseCaseDef.define({
  name: 'addStage',
  label: 'Добавить стадию',
  description:
    'Добавляет стадию в конец плана или перед названной: что будет готово и как это проверить — порознь. Срока нет — не назван. Номер стадии не меняется, по нему её называют остальные действия. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать. День последнего хода от правки плана не меняется.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user'],
  visible: true,
  policy: ProjectPolicy.rules.canManage,
  calls: [GetPolisUcDef],
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    name: StageInputFields.name,
    result: StageInputFields.result,
    check: StageInputFields.check,
    due: StageFields.due,
    before: StageFields.before,
  }),
  output: v.object({ stage: StageFields.stage }),
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    ProjectErrors.CLOSED,
    ProjectErrors.STAGE_NOT_FOUND,
  ],
  emits: [],
});
