import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import {
  GetParticipantsUcDef,
  GetPolisUcDef,
  PolisErrors,
} from '../../../polis/contract';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { NestedGoalVo } from '../nested-goal';
import { ProjectArDef } from '../project.ar';
import { ProjectErrors } from '../project.errors';
import { ProjectState } from '../project.state';

/** Открыто всем, и гостю: ход целей не скрывается. */
const LIST_NESTED_GOALS = {
  name: 'listNestedGoals',
  label: 'Вложенные цели',
  description:
    'Цели внутри цели или полиса, и закрытые: ход, сроки, последняя сдача и последний возврат, чем кончились и кто вправе принять. Назвали goalId — прямые вложенные этой цели по порядку, без внуков. Назвали polisId — все вложенные полиса на любой глубине в порядке заведения; откуда каждая — goalId и within. Верхние — в listProjects. Прошёл ли срок, решает клиент: день у каждого свой.',
  type: 'query',
  aggregate: ProjectArDef,
  callers: ['guest', 'user', 'system'],
  policy: allowAll,
  input: v.pipe(
    actionInput({
      goalId: v.pipe(
        v.optional(F.uuid('внешней цели')),
        v.description('Прямые вложенные этой цели; нет — назван polisId'),
      ),
      polisId: v.pipe(
        v.optional(ProjectState.entries.polisId),
        v.description('Все вложенные этого полиса; нет — назван goalId'),
      ),
    }),
    v.check(
      ({ goalId, polisId }) => !goalId !== !polisId,
      'Нужно одно из двух: goalId или polisId',
    ),
  ),
  output: v.array(NestedGoalVo),
  errors: [ProjectErrors.NOT_FOUND, PolisErrors.NOT_FOUND],
  visible: true,
} as const;

export const ListNestedGoalsUcDef = UseCaseDef.define({
  ...LIST_NESTED_GOALS,
  calls: [GetPolisUcDef, GetParticipantsUcDef, GetUsersByIdsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalListNestedGoalsUcDef =
  UseCaseDef.define(LIST_NESTED_GOALS);
