import { DomainRuleDef, ok, type ReadonlyAr, RulesDef } from 'dmg-core';
import { PolisErrors } from '../../polis/contract';
import type { GoalTree } from './goal-tree';
import type { ProjectAr } from './project.ar';
import { ProjectErrors } from './project.errors';
import type { CompanyCtx } from './project.policy';
import { ProjectRules } from './project.rules';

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

/** Внешняя, в которую кладут прошлую; `goalId` не назван — кладут верхнюю. */
export type ImportInsideCtx = {
  readonly goalId?: string;
  /** Нет, хотя и названа, — в этом полисе такой нет. */
  readonly outer: ReadonlyAr<ProjectAr> | undefined;
  readonly tree: GoalTree;
  readonly before?: string;
  readonly isOver: boolean;
};

const outerHere = DomainRuleDef.define({
  name: 'outerHere',
  label: 'Внешняя цель стоит в этом полисе',
  description: 'Кладут только внутрь цели того полиса, в который переносят.',
  error: ProjectErrors.NOT_FOUND,
  check: ({ goalId, outer }: ImportInsideCtx) =>
    goalId !== undefined && !outer
      ? ProjectErrors.NOT_FOUND.err({ projectId: goalId })
      : ok(),
});

const { noOwnPolis, outerOpen, outerNotSubmitted, onePlan, neighbourHere } =
  ProjectRules.rules;

const outerIsGoal = DomainRuleDef.define({
  ...{ name: 'outerIsGoal', label: noOwnPolis.label },
  description: 'Как у addGoal: в проект со своим полисом цель не кладут.',
  error: ProjectErrors.HAS_OWN_POLIS,
  check: ({ outer }: ImportInsideCtx) =>
    outer ? noOwnPolis.check({ project: outer }) : ok(),
});

const outerTakes = DomainRuleDef.define({
  ...{ name: 'outerTakes', label: 'Открытая — в открытую' },
  description:
    'Незакрытую цель в закрытую не кладут; закрытую — можно, внешняя при этом не открывается.',
  error: ProjectErrors.CLOSED,
  check: ({ outer, isOver }: ImportInsideCtx) =>
    outer && !isOver ? outerOpen.check({ project: outer }) : ok(),
});

const outerNotWaiting = DomainRuleDef.define({
  ...{ name: 'outerNotWaiting', label: outerNotSubmitted.label },
  description: 'Как у addGoal: в сданную не кладут и закрытую.',
  error: ProjectErrors.GOAL_WRONG_STATE,
  check: ({ outer }: ImportInsideCtx) =>
    outer ? outerNotSubmitted.check({ project: outer }) : ok(),
});

const outerPlan = DomainRuleDef.define({
  ...{ name: 'outerPlan', label: onePlan.label },
  description: 'Как у addGoal: в цель со стадиями вложенных не кладут.',
  error: ProjectErrors.PLAN_BUSY,
  check: ({ outer, tree }: ImportInsideCtx) =>
    outer ? onePlan.check({ project: outer, tree, adds: 'goal' }) : ok(),
});

const beforeNeighbour = DomainRuleDef.define({
  ...{ name: 'beforeNeighbour', label: neighbourHere.label },
  description: 'Как у addGoal; у верхней соседних нет, и before ей не нужен.',
  error: ProjectErrors.NOT_FOUND,
  check: ({ outer, tree, before }: ImportInsideCtx) => {
    if (before === undefined) return ok();
    return outer
      ? neighbourHere.check({ project: outer, tree, before })
      : ProjectErrors.NOT_FOUND.err({ projectId: before });
  },
});

export const ImportGoalRules = RulesDef.define({
  name: 'importGoal',
  label: 'Правила переноса прошлой цели',
  description: 'Временные: что можно перенести и куда.',
  rules: {
    daysPast,
    placeOpen,
    outerHere,
    outerIsGoal,
    outerTakes,
    outerNotWaiting,
    outerPlan,
    beforeNeighbour,
  },
});
