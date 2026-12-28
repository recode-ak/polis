import { actionInput } from '@polis/kernel';
import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import {
  GetParticipantsUcDef,
  GetPolisUcDef,
  PolisErrors,
} from '../../../polis/contract';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { NestedGoalVo } from '../nested-goal';
import { ProjectArDef } from '../project.ar';
import { ProjectState } from '../project.state';

/** Открыто всем, и гостю: ход целей не скрывается. */
const LIST_AWAITING_GOALS = {
  name: 'listAwaitingGoals',
  label: 'Вложенные цели, что ждут людей',
  description:
    'Открытые вложенные цели полиса на любой глубине, по которым нужен чей-то ход: сданные — ждут приёмки, step: submitted, и возвращённые, ещё не сданные снова, — step: started с returned. В порядке заведения; строка та же, что в listNestedGoals: кто вправе принять — acceptors, где стоит — within. Закрытых нет: остановили после сдачи — решать уже нечего. Стадии — не здесь, а в getProject.',
  type: 'query',
  aggregate: ProjectArDef,
  callers: ['guest', 'user', 'system'],
  policy: allowAll,
  input: actionInput({ polisId: ProjectState.entries.polisId }),
  output: v.array(NestedGoalVo),
  errors: [PolisErrors.NOT_FOUND],
  visible: true,
} as const;

export const ListAwaitingGoalsUcDef = UseCaseDef.define({
  ...LIST_AWAITING_GOALS,
  calls: [GetPolisUcDef, GetParticipantsUcDef, GetUsersByIdsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalListAwaitingGoalsUcDef =
  UseCaseDef.define(LIST_AWAITING_GOALS);
