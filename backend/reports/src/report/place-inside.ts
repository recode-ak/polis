import { ListPolisesUcDef, PolisErrors } from '@polis/domain/polis/contract';
import { ProjectErrors } from '@polis/domain/projects/contract';
import { ok } from 'dmg-core';
import type { Ask } from '../day-summary/day-entries';
import { type Polis, polisesOf } from '../day-summary/day-places';
import { dealsOf, type World } from '../day-summary/standing-now';
import type { BareEntry, Deal, PlaceNames } from './report-entries';

/**
 * О чём спросили, со всем, что внутри: полис с его полисами, кроме вложенных
 * компаний, или цель; вложенные цели — на любой глубине и те, что остались в
 * прежнем полисе. Проект, который был целью, — одно место, как его ни назови.
 */
export type Inside = {
  readonly world: World;
  /** Полис, а спросили о цели — кто ею управляет. */
  readonly polis: Polis;
  readonly goal: Deal | undefined;
  /** Дела самого места: цель или те, что стали этим полисом. */
  readonly own: readonly Deal[];
  /** Он сам, первым, и полисы внутри; у цели — пусто. */
  readonly polises: readonly Polis[];
  readonly deals: readonly Deal[];
};

export async function insideOf(
  ask: Ask,
  asked: {
    readonly polisId?: string | undefined;
    readonly goalId?: string | undefined;
  },
) {
  const all = await ask(ListPolisesUcDef, {});
  if (!all.ok) return all;
  const deals = await dealsOf(ask, all.value);
  if (!deals.ok) return deals;
  const world: World = { polises: all.value, deals: deals.value };
  const { goalId = '', polisId = '' } = asked;
  const deal = world.deals.find(({ projectId }) => projectId === goalId);
  if (goalId && !deal)
    return ProjectErrors.NOT_FOUND.err({ projectId: goalId });
  const at = deal?.polisId ?? polisId;
  const polis = world.polises.find((one) => one.polisId === at);
  if (!polis) return PolisErrors.NOT_FOUND.err({ polisId: at });

  const goal = deal?.ownPolisId ? undefined : deal;
  const polises = goal ? [] : polisesOf(polis, world.polises);
  const polisIds = new Set(polises.map(({ polisId }) => polisId));
  const byOuter = Map.groupBy(world.deals, ({ goalId }) => goalId);
  const withNested = (one: Deal): Deal[] => [
    one,
    ...(byOuter.get(one.projectId) ?? []).flatMap(withNested),
  ];
  const tops = goal
    ? [goal]
    : world.deals.filter(({ polisId }) => polisIds.has(polisId));
  return ok<Inside>({
    ...{ world, polis, goal, polises },
    own: goal ? [goal] : tops.filter(({ ownPolisId }) => ownPolisId === at),
    deals: [...new Set(tops.flatMap(withNested))],
  });
}

/** Записи полисов внутри и целей внутри, где бы их ни записали. */
export const whoseInside = ({ polises, deals }: Inside) => ({
  polisIds: polises.map(({ polisId }) => polisId),
  goalIds: deals.map(({ projectId }) => projectId),
  deals,
});

/** Стоит ли запись внутри. */
export function holderOf(inside: Inside) {
  const { polisIds, goalIds } = whoseInside(inside);
  const known = new Set([...polisIds, ...goalIds]);
  return ({ polisId, goalId = '' }: BareEntry): boolean =>
    known.has(polisId) || known.has(goalId);
}

/** Имена всех полисов и дел. */
export const namesOf = ({ polises, deals }: World): PlaceNames =>
  new Map([
    ...polises.map(({ polisId, name }) => [polisId, name] as const),
    ...deals.map(({ projectId, name }) => [projectId, name] as const),
  ]);
