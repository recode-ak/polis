import { actionInput } from '@polis/kernel';
import { F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { CompanyDayArDef } from '../company-day.ar';
import { CompanyDayErrors } from '../company-day.errors';
import { CompanyDayPolicy } from '../company-day.policy';
import { CompanyDayRules } from '../company-day.rules';
import { SummaryTimeFields } from '../company-day.state';

const SET_SUMMARY_TIME = {
  name: 'setSummaryTime',
  label: 'Назвать час итога дня',
  description:
    'Организатор компании называет час и пояс, в которые у неё собирают итог дня. Час один на всё, что внутри: подразделения, проекты, цели; вложенная компания называет свой. У компании назван хозяин — только из этого приложения. Первый промежуток после смены короче суток: он идёт от прежней границы до нового часа. Повтор с теми же часом и поясом — COMPANY_DAY_TIME_SAME. Нынешний час скажет getSummaryTime.',
  type: 'command',
  aggregate: CompanyDayArDef,
  callers: ['user', 'system'],
  visible: true,
  policy: CompanyDayPolicy.rules.canSetTime,
  rules: [
    CompanyDayRules.rules.timeSentByOwner,
    CompanyDayRules.rules.timeOfCompany,
    CompanyDayRules.rules.timeOfOpen,
  ],
  input: actionInput({ polisId: F.uuid('компании'), ...SummaryTimeFields }),
  output: v.object({}),
  errors: [
    PolisErrors.NOT_FOUND,
    PolisErrors.OWNER_APP_OTHER,
    CompanyDayErrors.NOT_COMPANY,
    PolisErrors.CLOSED,
    CompanyDayErrors.TIME_SAME,
  ],
  emits: [],
} as const;

export const SetSummaryTimeUcDef = UseCaseDef.define({
  ...SET_SUMMARY_TIME,
  calls: [GetPolisUcDef],
});

/** Та же операция в договоре для других приложений: соседей он не знает. */
export const ExternalSetSummaryTimeUcDef = UseCaseDef.define(SET_SUMMARY_TIME);
