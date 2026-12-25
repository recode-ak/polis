import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import { ProjectEvents } from '../project.events';
import { ProjectPolicy } from '../project.policy';
import { ProjectState, StageFields, StageInputFields } from '../project.state';

const RETURN_STAGE = {
  name: 'returnStage',
  label: 'Вернуть стадию',
  description:
    'Возвращает сданную стадию с замечанием: она снова идёт, пока её не сдадут ещё раз. Это ход. Кто, когда и почему вернул и в который раз, видно у стадии и после приёмки; прежняя сдача остаётся в истории. Принятую не вернуть. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canOrganize,
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    stage: StageFields.stage,
    words: StageInputFields.remark,
  }),
  output: v.object({}),
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    ProjectErrors.CLOSED,
    ProjectErrors.STAGE_NOT_FOUND,
    ProjectErrors.STAGE_WRONG_STATE,
  ],
  emits: [ProjectEvents.stageReturned],
} as const;

export const ReturnStageUcDef = UseCaseDef.define({
  ...RETURN_STAGE,
  calls: [GetPolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalReturnStageUcDef = UseCaseDef.define(RETURN_STAGE);
