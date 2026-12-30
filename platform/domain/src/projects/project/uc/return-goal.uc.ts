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
  StepInputFields,
} from '../project.state';
import { ProjectNoticeEvents } from '../project-notice.events';

const RETURN_GOAL = {
  name: 'returnGoal',
  label: 'Вернуть вложенную цель',
  description:
    'Возвращает сданную вложенную цель с замечанием: она снова в работе, пока её не сдадут ещё раз. Кто, когда и почему вернул и в который раз, видно и потом; прежняя сдача остаётся в истории. Принятую не вернуть. Решает её принимающий, нет — принимающий внешней, в которой она прямо стоит, нет — руководитель внешней. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canAccept,
  rules: [
    ProjectRules.rules.byPerson,
    ProjectRules.rules.sentByPolisOwner,
    ProjectRules.rules.goalNested,
  ],
  input: v.pipe(
    actionInput({
      projectId: ProjectState.entries.uuid,
      words: StepInputFields.remark,
      basis: ReturnBasis,
      saidBy: StepInputFields.saidBy,
    }),
    v.check((said) => isSaidByCustomer(said), SAID_BY_ALONE),
  ),
  output: v.object({}),
  errors: [
    ProjectErrors.NOT_FOUND,
    PolisErrors.NOT_FOUND,
    ProjectErrors.BY_PERSON_ONLY,
    PolisErrors.OWNER_APP_OTHER,
    ProjectErrors.NOT_NESTED,
    ProjectErrors.CLOSED,
    ProjectErrors.GOAL_WRONG_STATE,
    ProjectErrors.ACCEPTOR_DECIDES,
    ProjectErrors.CUSTOMER_ABSENT,
  ],
  emits: [ProjectEvents.goalReturned, ProjectNoticeEvents.nestedBack],
} as const;

export const ReturnGoalUcDef = UseCaseDef.define({
  ...RETURN_GOAL,
  calls: [GetPolisUcDef, GetParticipantsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalReturnGoalUcDef = UseCaseDef.define(RETURN_GOAL);
