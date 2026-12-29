import { isLedFrom } from '@polis/kernel';
import { DomainRuleDef, ok, RulesDef } from 'dmg-core';
import { PolisErrors } from '../../polis/contract';
import { CompanyDayErrors } from './company-day.errors';

/** Полис, у которого называют час, и откуда. */
export type SummaryPolisCtx = {
  readonly polis: {
    readonly kind: string;
    readonly ownerApp?: string | undefined;
    readonly closed?: unknown;
  };
  /** Имя, которым приложение подписало запрос; нет — не назвалось. */
  readonly app: string | undefined;
};

const timeSentByOwner = DomainRuleDef.define({
  name: 'timeSentByOwner',
  label: 'Называет приложение-хозяин',
  description:
    'У полиса назван хозяин — час итога и расписание недели называют только из этого приложения и командой `polis`; не назван — из любого.',
  error: PolisErrors.OWNER_APP_OTHER,
  check: ({ polis: { ownerApp }, app }: SummaryPolisCtx) =>
    ownerApp === undefined || isLedFrom(ownerApp, app)
      ? ok()
      : PolisErrors.OWNER_APP_OTHER.err({ ownerApp }),
});

const timeOfCompany = DomainRuleDef.define({
  name: 'timeOfCompany',
  label: 'Час — у компании',
  description: 'У подразделения и проекта своего часа нет: он у их компании.',
  error: CompanyDayErrors.NOT_COMPANY,
  check: ({ polis: { kind } }: SummaryPolisCtx) =>
    kind === 'company' ? ok() : CompanyDayErrors.NOT_COMPANY.err(),
});

const timeOfOpen = DomainRuleDef.define({
  name: 'timeOfOpen',
  label: 'Компания открыта',
  description: 'У закрытой компании час итога и расписание недели не меняют.',
  error: PolisErrors.CLOSED,
  check: ({ polis: { closed } }: SummaryPolisCtx) =>
    closed === undefined ? ok() : PolisErrors.CLOSED.err(),
});

export const CompanyDayRules = RulesDef.define({
  name: 'companyDay',
  label: 'Правила часа итога',
  description: 'У какого полиса и из какого приложения называют час итога.',
  rules: { timeSentByOwner, timeOfCompany, timeOfOpen },
});
