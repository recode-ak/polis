import { isLedFrom } from '@polis/kernel';
import { DomainRuleDef, ok, RulesDef } from 'dmg-core';
import { PolisErrors } from '../../polis/contract';
import type { SummaryPolisCtx } from '../company-day/company-day.rules';
import { CompanyWeekErrors } from './company-week.errors';

const weekSentByOwner = DomainRuleDef.define({
  name: 'weekSentByOwner',
  label: 'Называет приложение-хозяин',
  description:
    'У компании назван хозяин — день и час недели называют только из этого приложения и командой `polis`; не назван — из любого.',
  error: PolisErrors.OWNER_APP_OTHER,
  check: ({ polis: { ownerApp }, app }: SummaryPolisCtx) =>
    ownerApp === undefined || isLedFrom(ownerApp, app)
      ? ok()
      : PolisErrors.OWNER_APP_OTHER.err({ ownerApp }),
});

const weekOfCompany = DomainRuleDef.define({
  name: 'weekOfCompany',
  label: 'Неделя — у компании',
  description: 'У подразделения и проекта своей недели нет: она у их компании.',
  error: CompanyWeekErrors.NOT_COMPANY,
  check: ({ polis: { kind } }: SummaryPolisCtx) =>
    kind === 'company' ? ok() : CompanyWeekErrors.NOT_COMPANY.err(),
});

const weekOfOpen = DomainRuleDef.define({
  name: 'weekOfOpen',
  label: 'Компания открыта',
  description: 'У закрытой компании расписание недели не меняют.',
  error: PolisErrors.CLOSED,
  check: ({ polis: { closed } }: SummaryPolisCtx) =>
    closed === undefined ? ok() : PolisErrors.CLOSED.err(),
});

export const CompanyWeekRules = RulesDef.define({
  name: 'companyWeek',
  label: 'Правила расписания недели',
  description: 'У какого полиса и из какого приложения называют неделю.',
  rules: { weekSentByOwner, weekOfCompany, weekOfOpen },
});
