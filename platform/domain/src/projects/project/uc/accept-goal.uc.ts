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
  StepInputFields,
} from '../project.state';
import { ProjectNoticeEvents } from '../project-notice.events';

const ACCEPT_GOAL = {
  name: 'acceptGoal',
  label: 'Принять вложенную цель',
  description:
    'Принимает сданную вложенную цель, и она выполнена насовсем: откатить нельзя, доделка — новая цель. Решает её принимающий, нет — принимающий внешней, в которой она прямо стоит, нет — руководитель внешней. Названный говорит сам: `basis: own`; руководитель внешней говорит, со слов заказчика принял или проверил сам и чьи это слова; система слов не проверяет. Заказчик — верхней цели. Слова, день и автор видны всем и остаются в истории: секретов и чужих тайн не писать.',
  type: 'command',
  aggregate: ProjectArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: ProjectPolicy.rules.canAccept,
  rules: [
    ProjectRules.rules.byPerson,
    ProjectRules.rules.sentByPolisOwner,
    ProjectRules.rules.goalNested,
    ProjectRules.rules.insideClosed,
  ],
  input: v.pipe(
    actionInput({
      projectId: ProjectState.entries.uuid,
      words: StepInputFields.words,
      basis: AcceptanceBasis,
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
    ProjectErrors.INSIDE_OPEN,
    ProjectErrors.CLOSED,
    ProjectErrors.GOAL_WRONG_STATE,
    ProjectErrors.ACCEPTOR_DECIDES,
    ProjectErrors.CUSTOMER_ABSENT,
  ],
  emits: [ProjectEvents.completed, ProjectNoticeEvents.nestedClosed],
} as const;

export const AcceptGoalUcDef = UseCaseDef.define({
  ...ACCEPT_GOAL,
  calls: [GetPolisUcDef, GetParticipantsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalAcceptGoalUcDef = UseCaseDef.define(ACCEPT_GOAL);
