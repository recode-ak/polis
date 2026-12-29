import { actionInput } from '@polis/kernel';
import { F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { CompanyDayRules } from '../../company-day/company-day.rules';
import { CompanyWeekArDef } from '../company-week.ar';
import { CompanyWeekErrors } from '../company-week.errors';
import { CompanyWeekPolicy } from '../company-week.policy';
import { CompanyWeekRules } from '../company-week.rules';
import { NextWeekVo, WeekTimeFields } from '../company-week.state';

const SET_WEEK_TIME = {
  name: 'setWeekTime',
  label: 'Назвать расписание недели',
  description:
    'Организатор компании называет день недели и час, когда у неё складывают отчёт за неделю, или возвращает обычные — понедельник, 9:00. Одни на всё, что внутри: подразделения, проекты, цели; вложенная компания называет свои. В неделю входят дни, чей итог к этому часу закрыт: понедельник, 9:00 — с понедельника по воскресенье, воскресенье, 9:00 — с воскресенья по субботу. Какие вышли, видно в ответе, week. Прошедшие недели остаются как были, следующая после смены дня короче; начатую дособирают по прежнему расписанию. Пояс — у итога дня, setSummaryTime. У компании назван хозяин — только из этого приложения. Повтор — COMPANY_WEEK_TIME_SAME. Нынешнее расписание скажет getWeekTime. Самих отчётов polis пока не складывает.',
  type: 'command',
  aggregate: CompanyWeekArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: CompanyWeekPolicy.rules.canSetWeekTime,
  rules: [
    CompanyDayRules.rules.timeSentByOwner,
    CompanyWeekRules.rules.weekOfCompany,
    CompanyDayRules.rules.timeOfOpen,
  ],
  input: actionInput({
    polisId: F.uuid('компании'),
    time: v.pipe(
      v.nullable(v.strictObject(WeekTimeFields)),
      v.description('День недели и час; null — вернуть обычные'),
    ),
  }),
  output: v.object({ week: NextWeekVo }),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    CompanyWeekErrors.NOT_COMPANY,
    PolisErrors.CLOSED,
    CompanyWeekErrors.TIME_SAME,
  ],
  emits: [],
} as const;

export const SetWeekTimeUcDef = UseCaseDef.define({
  ...SET_WEEK_TIME,
  calls: [GetPolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalSetWeekTimeUcDef = UseCaseDef.define(SET_WEEK_TIME);
