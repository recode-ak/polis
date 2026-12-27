import { actionInput } from '@polis/kernel';
import { UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import {
  GetParticipantsUcDef,
  GetPolisUcDef,
  PolisErrors,
} from '../../../polis/contract';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import { ProjectEvents } from '../project.events';
import { ProjectPolicy } from '../project.policy';
import { ProjectRules } from '../project.rules';
import {
  AcceptanceBasis,
  isSaidByCustomer,
  ProjectState,
  SAID_BY_ALONE,
  StageFields,
  StageInputFields,
} from '../project.state';
import { ProjectNoticeEvents } from '../project-notice.events';

const ACCEPT_STAGE = {
  name: 'acceptStage',
  label: 'Принять стадию',
  description:
    'Принимает сданную стадию насовсем: откатить нельзя, доделка — новая стадия. Назван принимающий — принимает только он и говорит сам: `basis: own`. Не назван — организатор, и он говорит, со слов заказчика принял или проверил сам и чьи это слова; система слов не проверяет. Заказчик сказал раньше — об этом в словах: день приёмки — день записи. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canAccept,
  rules: [ProjectRules.rules.sentByPolisOwner],
  input: v.pipe(
    actionInput({
      projectId: ProjectState.entries.uuid,
      stage: StageFields.stage,
      words: StageInputFields.words,
      basis: AcceptanceBasis,
      saidBy: StageInputFields.saidBy,
    }),
    v.check((said) => isSaidByCustomer(said), SAID_BY_ALONE),
  ),
  output: v.object({}),
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    ProjectErrors.CLOSED,
    ProjectErrors.STAGE_NOT_FOUND,
    ProjectErrors.STAGE_WRONG_STATE,
    ProjectErrors.ACCEPTOR_DECIDES,
    ProjectErrors.CUSTOMER_ABSENT,
  ],
  emits: [ProjectEvents.stageAccepted, ProjectNoticeEvents.stagePassed],
} as const;

export const AcceptStageUcDef = UseCaseDef.define({
  ...ACCEPT_STAGE,
  calls: [GetPolisUcDef, GetParticipantsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalAcceptStageUcDef = UseCaseDef.define(ACCEPT_STAGE);
