import { actionInput, TimeZoneField } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ListDoneWorkUcDef } from '../../../labor/contract';
import { ListPolisesUcDef, PolisErrors } from '../../../polis/contract';
import {
  ListDealStepsUcDef,
  ListDealsUcDef,
  ListDealTasksUcDef,
  ListDoneTasksUcDef,
  ProjectErrors,
} from '../../../projects/contract';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { DaysFields, daysInOrder } from '../../report/report-days';
import { WeekReportArDef } from '../week-report.ar';
import { WeekVo } from '../week-view';

/** Больше за раз не читают: дней в году. */
const MAX_DAYS = 366;
const DAY = 86_400_000;

/** Открыто всем, и гостю, как и сами записи. */
const LIST_WEEKS = {
  name: 'listWeeks',
  label: 'Недели дела',
  description:
    'Что сделано за недели, от ранних к поздним: отчёт, дни и записи — у компании, подразделения, проекта, цели и вложенной цели одним вызовом. Полиса, polisId, — со всем, что внутри него; вложенную компанию спрашивают отдельно: у неё свои недели. Цели, goalId, — со всеми вложенными, и с тем, что записали в прежних полисах; проект, который был целью, отвечает одинаково, назови хоть polisId, хоть goalId. С goalId можно назвать человека, personId: только его записи и отчёты о нём. У проекта и цели отчёт — дела, deeds, их складывает polis, или рассказ, words, — его прислало приложение; у компании и подразделения — строки, по одной на проект, и «Текущие», outside. Недели, собранные раньше, остались словами. Недели, которые задевают from–to, приходят целиком, а позже нынешней — нет; пустые — со дня, когда дело завели, у компании и подразделения — когда записали в polis, до закрытия. До записи — entries или, у компании, где их бывают сотни в день, listReports с inside за один день.',
  type: 'query',
  aggregate: WeekReportArDef,
  callers: ['guest', 'user', 'system'],
  visible: true,
  policy: allowAll,
  input: v.pipe(
    actionInput({
      goalId: v.pipe(
        v.optional(F.uuid('цели')),
        v.description('Недели этой цели или проекта; нет — назван polisId'),
      ),
      polisId: v.pipe(
        v.optional(F.uuid('полиса')),
        v.description('Недели этого полиса; нет — назван goalId'),
      ),
      personId: v.pipe(
        v.optional(F.uuid('человека')),
        v.description(
          'Только о нём, вместе с goalId; незнакомый — просто без записей; нет — обо всех',
        ),
      ),
      ...{ from: DaysFields.from, to: DaysFields.to },
      entries: v.pipe(
        v.optional(v.literal(true)),
        v.description('Дать и сами записи; нет — только их число по дням'),
      ),
    }),
    v.check(
      ({ goalId, polisId }) => !goalId !== !polisId,
      'Нужно одно из двух: goalId или polisId',
    ),
    v.check(
      ({ goalId, personId }) => !personId || goalId !== undefined,
      'О человеке — только с целью: назови goalId',
    ),
    daysInOrder(),
    v.check(
      // Дня нет в календаре — об этом уже сказало само поле.
      ({ from, to }) => !(Date.parse(to) - Date.parse(from) >= MAX_DAYS * DAY),
      `Не больше ${MAX_DAYS} дней за раз`,
    ),
  ),
  output: v.object({
    weeks: v.pipe(v.array(WeekVo), v.description('Недели, от ранних')),
    timeZone: v.pipe(
      TimeZoneField,
      v.description(
        'Пояс компании: по нему закрытие поручения и конец работы относят к дню',
      ),
    ),
  }),
  errors: [PolisErrors.NOT_FOUND, ProjectErrors.NOT_FOUND],
} as const;

export const ListWeeksUcDef = UseCaseDef.define({
  ...LIST_WEEKS,
  calls: [
    ListPolisesUcDef,
    ListDealsUcDef,
    ListDealStepsUcDef,
    ListDealTasksUcDef,
    ListDoneTasksUcDef,
    ListDoneWorkUcDef,
    GetUsersByIdsUcDef,
  ],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalListWeeksUcDef = UseCaseDef.define(LIST_WEEKS);
