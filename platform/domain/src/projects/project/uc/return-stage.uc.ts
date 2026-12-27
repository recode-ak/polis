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
  isSaidByCustomer,
  ProjectState,
  ReturnBasis,
  SAID_BY_ALONE,
  StageFields,
  StageInputFields,
} from '../project.state';
import { ProjectNoticeEvents } from '../project-notice.events';

const RETURN_STAGE = {
  name: 'returnStage',
  label: 'Вернуть стадию',
  description:
    'Возвращает сданную стадию с замечанием: она снова идёт, пока её не сдадут ещё раз. Это ход. Кто, когда и почему вернул и в который раз, видно у стадии и после приёмки; прежняя сдача остаётся в истории. Принятую не вернуть. Назван принимающий — возвращает только он; не назван — организатор, и он может сказать, со слов заказчика вернул или сам и чьи это слова. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.',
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
      words: StageInputFields.remark,
      basis: ReturnBasis,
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
  emits: [ProjectEvents.stageReturned, ProjectNoticeEvents.stageBack],
} as const;

export const ReturnStageUcDef = UseCaseDef.define({
  ...RETURN_STAGE,
  calls: [GetPolisUcDef, GetParticipantsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalReturnStageUcDef = UseCaseDef.define(RETURN_STAGE);
