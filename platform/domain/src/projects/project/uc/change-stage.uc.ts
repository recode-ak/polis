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

const CHANGE_STAGE = {
  name: 'changeStage',
  label: 'Изменить стадию',
  description:
    'Меняет имя стадии, что будет готово или как это проверить, пока она не сдана; чего не назвать, то прежнее. Причина — по желанию; не назвал — позже не добавить. Прежний текст остаётся в истории, день правки виден у стадии. Срок здесь не меняется — его переносят. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать. День последнего хода прежний.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canManage,
  rules: [ProjectRules.rules.sentByPolisOwner],
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    stage: StageFields.stage,
    name: v.optional(StageInputFields.name),
    result: v.optional(StageInputFields.result),
    check: v.optional(StageInputFields.check),
    reason: StageInputFields.changeReason,
  }),
  output: v.object({}),
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    ProjectErrors.CLOSED,
    ProjectErrors.STAGE_NOT_FOUND,
    ProjectErrors.STAGE_WRONG_STATE,
    ProjectErrors.NOTHING_CHANGED,
  ],
  emits: [ProjectEvents.stageChanged],
} as const;

export const ChangeStageUcDef = UseCaseDef.define({
  ...CHANGE_STAGE,
  calls: [GetPolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalChangeStageUcDef = UseCaseDef.define(CHANGE_STAGE);
