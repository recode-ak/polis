import { actionInput, PersonVo, TimeZoneField } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { ListPolisesUcDef, PolisErrors } from '../../../polis/contract';
import { GetUsersByIdsUcDef } from '../../../user/contract';
import { CompanyWeekArDef } from '../company-week.ar';
import { NextWeekVo, WeekTimeFields } from '../company-week.state';

/** Открыто всем, и гостю, как и сам отчёт. */
const GET_WEEK_TIME = {
  name: 'getWeekTime',
  label: 'Расписание недели',
  description:
    'В какой день недели и час складывают отчёт за неделю и какие дни в неё войдут: у компании, внутри которой стоит названный полис, или у него самого, если компания — он. Компания расписания не называла — действует понедельник, 9:00, неделя идёт с понедельника по воскресенье, и named нет. Самих отчётов polis пока не складывает.',
  type: 'query',
  aggregate: CompanyWeekArDef,
  callers: ['guest', 'user', 'system'],
  visible: true,
  policy: allowAll,
  input: actionInput({
    polisId: v.pipe(
      F.uuid('полиса'),
      v.description('Любой полис: компания, подразделение или проект'),
    ),
  }),
  output: v.object({
    company: v.pipe(
      v.object({
        polisId: F.uuid('компании'),
        name: F.string('Имя компании сейчас'),
      }),
      v.description('Чьё это расписание: ближайшая компания, считая сам полис'),
    ),
    ...WeekTimeFields,
    timeZone: v.pipe(
      TimeZoneField,
      v.description('Часовой пояс — тот же, что у итога дня: setSummaryTime'),
    ),
    named: v.pipe(
      v.optional(
        v.object({ by: PersonVo, at: F.timestamp('когда расписание назвали') }),
      ),
      v.description('Кто и когда назвал день и час; нет — не называли'),
    ),
    week: NextWeekVo,
  }),
  errors: [PolisErrors.NOT_FOUND],
} as const;

export const GetWeekTimeUcDef = UseCaseDef.define({
  ...GET_WEEK_TIME,
  calls: [ListPolisesUcDef, GetUsersByIdsUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalGetWeekTimeUcDef = UseCaseDef.define(GET_WEEK_TIME);
