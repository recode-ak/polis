import { actionInput } from '@polis/kernel';
import { allowAll, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ListDoneWorkUcDef } from '../../../labor/contract';
import {
  GetPolisUcDef,
  ListPolisesUcDef,
  PolisErrors,
} from '../../../polis/contract';
import {
  ListDealsUcDef,
  ListDoneTasksUcDef,
  ProjectErrors,
} from '../../../projects/contract';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { ReportArDef } from '../report.ar';
import { ReportState } from '../report.state';
import { DaysFields, daysInOrder, EntriesVo } from '../report-days';

/** Открыто всем, и гостю: что сделано, не скрывается. */
const LIST_REPORTS = {
  name: 'listReports',
  label: 'Что сделано за дни',
  description:
    'Что сделано за дни, от ранних к поздним: отчёты, поручения, закрытые выполненными, и работа с агентами — одним списком. Полиса, polisId, — его собственные отчёты и поручения, те же всех целей, что стояли в нём, и работа по делам, которыми он управляет сейчас; со всем, что внутри, — с inside, а без него вложенные полисы спрашивают отдельно. Цели, goalId, — все её записи, и из прежних полисов; у ставшей проектом со своим полисом новые отчёты и поручения — в том полисе, а работа здесь вся. День отчёта назвал записавший, а день задачи и работы — тот, что шёл в поясе timeZone, когда её закрыли или она кончилась. Задачу закрыли молча, слова стёрли или работу скрыли — запись остаётся, без words. Идущей и ещё не разобранной работы здесь нет: она встанет в день своего конца, и прошедший день может пополниться. О задачах приложения говорит оно само: здесь их нет. Пусто — за эти дни ничего не записано.',
  type: 'query',
  aggregate: ReportArDef,
  callers: ['guest', 'user', 'system'],
  visible: true,
  policy: allowAll,
  input: v.pipe(
    actionInput({
      goalId: v.pipe(
        ReportState.entries.goalId,
        v.description('Записи этой цели; нет — назван polisId'),
      ),
      polisId: v.pipe(
        v.optional(ReportState.entries.polisId),
        v.description('Записи этого полиса; нет — назван goalId'),
      ),
      inside: v.pipe(
        v.optional(v.literal(true)),
        v.description(
          'Со всем, что внутри: вложенные цели на любой глубине, и те, что остались в прежнем полисе, и полисы внутри, кроме вложенных компаний. Проект, который был целью, отвечает одинаково по polisId и по goalId — и тем, что записали, пока он был целью. Нет — только само место, как описано выше',
        ),
      ),
      ...DaysFields,
    }),
    v.check(
      ({ goalId, polisId }) => !goalId !== !polisId,
      'Нужно одно из двух: goalId или polisId',
    ),
    daysInOrder(),
  ),
  output: EntriesVo,
  errors: [PolisErrors.NOT_FOUND, ProjectErrors.NOT_FOUND],
} as const;

export const ListReportsUcDef = UseCaseDef.define({
  ...LIST_REPORTS,
  calls: [
    ListDoneTasksUcDef,
    ListDealsUcDef,
    ListDoneWorkUcDef,
    GetPolisUcDef,
    ListPolisesUcDef,
    GetUsersByIdsUcDef,
  ],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalListReportsUcDef = UseCaseDef.define(LIST_REPORTS);
