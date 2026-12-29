import { actionInput, PersonVo } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ListPolisesUcDef, PolisErrors } from '../../../polis/contract';
import { ListDealsUcDef, ProjectErrors } from '../../../projects/contract';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { ReportingMarkArDef } from '../reporting-mark.ar';
import { ReportingMarkField } from '../reporting-mark.state';

/** Открыто всем, и гостю, как и сам итог. */
const GET_REPORTING_MARK = {
  name: 'getReportingMark',
  label: 'Метка отчётности',
  description:
    'Какая метка действует на дело или полис и где она стоит: своя, а нет её — ближайшая снаружи, и над компанией тоже. Помеченное polis за итогом дня не читает: итог там — присланное приложением. Пустой ответ — не помечено.',
  type: 'query',
  aggregate: ReportingMarkArDef,
  callers: ['guest', 'user', 'system'],
  visible: true,
  policy: allowAll,
  input: v.pipe(
    actionInput({
      polisId: v.pipe(
        v.optional(F.uuid('полиса')),
        v.description('Метка этого полиса; нет — назван goalId'),
      ),
      goalId: v.pipe(
        v.optional(F.uuid('дела')),
        v.description('Метка этой цели или проекта; нет — назван polisId'),
      ),
    }),
    v.check(
      ({ goalId, polisId }) => !goalId !== !polisId,
      'Нужно одно из двух: goalId или polisId',
    ),
  ),
  output: v.object({
    active: v.pipe(
      v.optional(
        v.object({
          mark: ReportingMarkField,
          polis: v.pipe(
            v.object({
              polisId: F.uuid('полиса'),
              name: F.string('Имя полиса сейчас'),
            }),
            v.description('Где стоит метка: этот полис, а названа goal — она'),
          ),
          goal: v.pipe(
            v.optional(
              v.object({
                projectId: F.uuid('цели'),
                name: F.string('Имя цели сейчас'),
              }),
            ),
            v.description('Цель, на которой стоит метка; нет — на полисе'),
          ),
          by: v.pipe(
            v.optional(PersonVo),
            v.description('Кто поставил; нет — приложение, app'),
          ),
          app: v.pipe(
            v.optional(F.string('Имя приложения')),
            v.description('Какое приложение поставило; нет — человек, by'),
          ),
          at: F.timestamp('когда поставили'),
        }),
      ),
      v.description('Действующая метка; нет — не помечено'),
    ),
  }),
  errors: [PolisErrors.NOT_FOUND, ProjectErrors.NOT_FOUND],
} as const;

export const GetReportingMarkUcDef = UseCaseDef.define({
  ...GET_REPORTING_MARK,
  calls: [ListDealsUcDef, ListPolisesUcDef, GetUsersByIdsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalGetReportingMarkUcDef =
  UseCaseDef.define(GET_REPORTING_MARK);
