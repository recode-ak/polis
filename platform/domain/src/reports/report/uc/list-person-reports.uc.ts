import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ListDoneWorkUcDef } from '../../../labor/contract';
import { ListPolisesUcDef } from '../../../polis/contract';
import { ListDealsUcDef, ListDoneTasksUcDef } from '../../../projects/contract';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { ReportArDef } from '../report.ar';
import { DaysFields, daysInOrder, EntriesVo } from '../report-days';

/** Открыто всем, и гостю: что сделано, не скрывается. */
const LIST_PERSON_REPORTS = {
  name: 'listPersonReports',
  label: 'Что сделал человек за дни',
  description:
    'Что сделал один человек за дни во всех полисах, от ранних к поздним: его отчёты и отчёты приложений о нём, поручения, где он исполнитель, закрытые выполненными, и его работа с агентами — одним списком. Входят и закрытые полисы, и те, откуда он вышел. Строка о нём в общем отчёте не входит: общий отчёт отдаёт listReports. Поручение, которое он закрыл за другого, — труд исполнителя, и здесь его нет. Полис у работы — тот, что управляет делом сейчас, у отчёта и поручения — тот, где их записали. День отчёта назвал записавший, а день задачи и работы — тот, что шёл в поясе timeZone, когда её закрыли или она кончилась. Задачу закрыли молча, слова стёрли или работу скрыли — запись остаётся, без words. Идущей и ещё не разобранной работы здесь нет: она встанет в день своего конца, и прошедший день может пополниться. О задачах приложения говорит оно само: здесь их нет. Срез любого человека видят все, и гость. Пусто — за эти дни ничего не записано или человек незнаком: отказа нет.',
  type: 'query',
  aggregate: ReportArDef,
  callers: ['guest', 'user', 'system'],
  visible: true,
  policy: allowAll,
  input: v.pipe(
    actionInput({
      personId: v.pipe(
        F.uuid('человека'),
        v.description('Чей труд; незнакомый — просто без записей'),
      ),
      ...DaysFields,
    }),
    daysInOrder(),
  ),
  output: EntriesVo,
  errors: [],
} as const;

export const ListPersonReportsUcDef = UseCaseDef.define({
  ...LIST_PERSON_REPORTS,
  calls: [
    ListDoneTasksUcDef,
    ListDoneWorkUcDef,
    ListDealsUcDef,
    ListPolisesUcDef,
    GetUsersByIdsUcDef,
  ],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalListPersonReportsUcDef =
  UseCaseDef.define(LIST_PERSON_REPORTS);
