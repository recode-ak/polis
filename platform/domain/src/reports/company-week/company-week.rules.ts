import { DomainRuleDef, ok, RulesDef } from 'dmg-core';
import type { SummaryPolisCtx } from '../company-day/company-day.rules';
import { CompanyWeekErrors } from './company-week.errors';

const weekOfCompany = DomainRuleDef.define({
  name: 'weekOfCompany',
  label: 'Неделя — у компании',
  description: 'У подразделения и проекта своей недели нет: она у их компании.',
  error: CompanyWeekErrors.NOT_COMPANY,
  check: ({ polis: { kind } }: SummaryPolisCtx) =>
    kind === 'company' ? ok() : CompanyWeekErrors.NOT_COMPANY.err(),
});

export const CompanyWeekRules = RulesDef.define({
  name: 'companyWeek',
  label: 'Правила расписания недели',
  description:
    'У какого полиса называют неделю; приложение и закрытую компанию проверяют правила часа итога.',
  rules: { weekOfCompany },
});
