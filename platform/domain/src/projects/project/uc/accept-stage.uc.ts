import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import { ProjectEvents } from '../project.events';
import { ProjectPolicy } from '../project.policy';
import { ProjectState, StageFields } from '../project.state';

export const AcceptStageUcDef = UseCaseDef.define({
  name: 'acceptStage',
  label: 'Принять стадию',
  description:
    'Принимает сданную стадию насовсем: откатить нельзя, доделка — новая стадия. Со слов заказчика или своими, ставит система: есть у проекта заказчик в этот день — с его слов. Это заявляет руководитель, система слов не проверяет. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user'],
  visible: true,
  policy: ProjectPolicy.rules.canLead,
  calls: [GetPolisUcDef],
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    stage: StageFields.stage,
    words: StageFields.words,
  }),
  output: v.object({}),
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    ProjectErrors.CLOSED,
    ProjectErrors.STAGE_NOT_FOUND,
    ProjectErrors.STAGE_WRONG_STATE,
  ],
  emits: [ProjectEvents.stageAccepted],
});
