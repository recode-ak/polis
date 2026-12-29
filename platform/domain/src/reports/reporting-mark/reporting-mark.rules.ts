import { isLedFrom } from '@polis/kernel';
import { DomainRuleDef, ok, RulesDef } from 'dmg-core';
import { PolisErrors } from '../../polis/contract';

/** Чей полис и откуда ставят метку. */
type MarkOwnerCtx = {
  readonly polis: { readonly ownerApp?: string | undefined };
  /** Имя, которым приложение подписало запрос; нет — не назвалось. */
  readonly app: string | undefined;
  /** За вызовом нет человека. */
  readonly alone: boolean;
};

const markSentByOwner = DomainRuleDef.define({
  name: 'markSentByOwner',
  label: 'Ставит приложение-хозяин',
  description:
    'У полиса назван хозяин — человек ставит метку только из этого приложения и командой `polis`, без человека — только само это приложение; не назван — человек из любого.',
  error: PolisErrors.OWNER_APP_OTHER,
  check: ({ polis: { ownerApp }, app, alone }: MarkOwnerCtx) =>
    ownerApp === undefined ||
    (alone ? app === ownerApp : isLedFrom(ownerApp, app))
      ? ok()
      : PolisErrors.OWNER_APP_OTHER.err({ ownerApp }),
});

export const ReportingMarkRules = RulesDef.define({
  name: 'reportingMark',
  label: 'Правила метки отчётности',
  description: 'Из какого приложения ставят и снимают метку.',
  rules: { markSentByOwner },
});
