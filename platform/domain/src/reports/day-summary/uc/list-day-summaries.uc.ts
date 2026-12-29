import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ListDoneWorkUcDef } from '../../../labor/contract';
import { ListPolisesUcDef, PolisErrors } from '../../../polis/contract';
import {
  ListDealsUcDef,
  ListDoneTasksUcDef,
  ProjectErrors,
} from '../../../projects/contract';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { DaysFields, daysInOrder } from '../../report/report-days';
import { DaySummaryArDef } from '../day-summary.ar';
import { DaySummaryVo } from '../day-summary-view';

/** Открыто всем, и гостю, как и сами записи. */
const LIST_DAY_SUMMARIES = {
  name: 'listDaySummaries',
  label: 'Итоги дней',
  description:
    'Итоги за дни, от ранних к поздним: что сделано, кем, что мешает, срок и сколько принято. Полиса, polisId, — его собственные и целей, что стояли в нём при сборке; вложенные полисы спрашивают отдельно. Цели, goalId, — все её итоги, и собранные в прежних полисах; у проекта со своим полисом — итоги этого полиса и те, что были, пока он был целью. Итог собирают раз в день, в час компании, и больше не меняют: чего в нём нет, видно числом missed. Дня в ответе нет — в этот день ничего не сделано или его ещё собирают: смотри upTo.',
  type: 'query',
  aggregate: DaySummaryArDef,
  callers: ['guest', 'user', 'system'],
  visible: true,
  policy: allowAll,
  input: v.pipe(
    actionInput({
      goalId: v.pipe(
        v.optional(F.uuid('цели')),
        v.description('Итоги этой цели или проекта; нет — назван polisId'),
      ),
      polisId: v.pipe(
        v.optional(F.uuid('полиса')),
        v.description('Итоги этого полиса и его целей; нет — назван goalId'),
      ),
      ...{ from: DaysFields.from, to: DaysFields.to },
    }),
    v.check(
      ({ goalId, polisId }) => !goalId !== !polisId,
      'Нужно одно из двух: goalId или polisId',
    ),
    daysInOrder(),
  ),
  output: v.object({
    summaries: v.pipe(
      v.array(DaySummaryVo),
      v.description(
        'Итоги по дням; за один день — сам полис раньше своих целей. Сменили час — за один day их бывает два, различают from и to',
      ),
    ),
    upTo: v.pipe(
      v.optional(F.timestamp('докуда собрано')),
      v.description(
        'Докуда итоги собраны у компании: день кончился раньше, а итога нет — ничего не сделано, позже — ещё собирается; нет — не собирали ни разу',
      ),
    ),
  }),
  errors: [PolisErrors.NOT_FOUND, ProjectErrors.NOT_FOUND],
} as const;

export const ListDaySummariesUcDef = UseCaseDef.define({
  ...LIST_DAY_SUMMARIES,
  calls: [
    ListPolisesUcDef,
    ListDealsUcDef,
    ListDoneTasksUcDef,
    ListDoneWorkUcDef,
    GetUsersByIdsUcDef,
  ],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalListDaySummariesUcDef =
  UseCaseDef.define(LIST_DAY_SUMMARIES);
