import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import { ProjectEvents } from '../project.events';
import { ProjectPolicy } from '../project.policy';
import {
  AcceptanceBasis,
  ProjectState,
  StageFields,
  StageInputFields,
} from '../project.state';

const ACCEPT_STAGE = {
  name: 'acceptStage',
  label: 'Принять стадию',
  description:
    'Принимает сданную стадию насовсем: откатить нельзя, доделка — новая стадия. Со слов заказчика или проверили сами — говорит организатор, который принял, система слов не проверяет. Заказчик сказал раньше — об этом в словах: день приёмки — день записи. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canOrganize,
  input: actionInput({
    projectId: ProjectState.entries.uuid,
    stage: StageFields.stage,
    words: StageInputFields.words,
    basis: AcceptanceBasis,
  }),
  output: v.object({}),
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    ProjectErrors.CLOSED,
    ProjectErrors.STAGE_NOT_FOUND,
    ProjectErrors.STAGE_WRONG_STATE,
    ProjectErrors.CUSTOMER_ABSENT,
  ],
  emits: [ProjectEvents.stageAccepted],
} as const;

export const AcceptStageUcDef = UseCaseDef.define({
  ...ACCEPT_STAGE,
  calls: [GetPolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalAcceptStageUcDef = UseCaseDef.define(ACCEPT_STAGE);
