import { DomainRuleDef, ok, RulesDef } from 'dmg-core';
import { PolisErrors } from '../../polis/contract';
import { ProjectErrors } from './project.errors';
import type { CompanyCtx } from './project.policy';

// Временно, 270: весь файл уйдёт вместе с `importGoal`.

/** Все дни, которые назвали, и сегодняшний. */
export type PastDaysCtx = {
  readonly days: readonly string[];
  readonly today: string;
};

const daysPast = DomainRuleDef.define({
  name: 'daysPast',
  label: 'Все дни уже наступили',
  description:
    'Переносят прошлое: ни один день не позже сегодняшнего, по UTC. Порядок дней между собой не сверяется.',
  error: ProjectErrors.DAY_AHEAD,
  check: ({ days, today }: PastDaysCtx) => {
    const day = days.find((named) => named > today);
    return day === undefined ? ok() : ProjectErrors.DAY_AHEAD.err({ day });
  },
});

const placeOpen = DomainRuleDef.define({
  name: 'placeOpen',
  label: 'Открытая цель — в открытый полис',
  description:
    'Незакрытую цель в закрытый полис не переносят; закрытую — можно, полис при этом не открывается.',
  error: PolisErrors.CLOSED,
  check: ({ company, isOver }: CompanyCtx & { readonly isOver: boolean }) =>
    company.isClosed && !isOver ? PolisErrors.CLOSED.err() : ok(),
});

export const ImportGoalRules = RulesDef.define({
  name: 'importGoal',
  label: 'Правила переноса прошлой цели',
  description: 'Временные: что можно перенести и куда.',
  rules: { daysPast, placeOpen },
});
