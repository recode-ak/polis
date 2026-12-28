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

const ADD_STAGE = {
  name: 'addStage',
  label: 'Добавить стадию',
  description:
    'Добавляет стадию в конец плана или перед названной: что будет готово и как это проверить — порознь. Внутри вложенные цели — стадию не добавить; самой вложенной — тоже: её делят на цели внутри неё. Срока нет — не назван. Номер стадии не меняется, по нему её называют остальные действия. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать. День последнего хода от правки плана не меняется.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canManage,
  rules: [
    ProjectRules.rules.sentByPolisOwner,
    ProjectRules.rules.goalTop,
    ProjectRules.rules.onePlan,
  ],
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
    PolisErrors.OWNER_APP_OTHER,
    ProjectErrors.INSIDE_GOAL,
    ProjectErrors.PLAN_BUSY,
    ProjectErrors.CLOSED,
    ProjectErrors.STAGE_NOT_FOUND,
  ],
  emits: [ProjectEvents.stageAdded],
} as const;

export const AddStageUcDef = UseCaseDef.define({
  ...ADD_STAGE,
  calls: [GetPolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalAddStageUcDef = UseCaseDef.define(ADD_STAGE);
