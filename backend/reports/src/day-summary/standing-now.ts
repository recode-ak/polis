import { ListDealsUcDef } from '@polis/domain/projects/contract';
import type { DayRecord, DaySummaryAr, PlaceRef } from '@polis/domain/reports';
import { PlaceTree } from '@polis/domain/reports';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer } from '@polis/kernel';
import { ok } from 'dmg-core';
import type { BareEntry, Deal, PlaceNames } from '../report/report-entries';
import { type Ask, entriesIn, type Period, type Sources } from './day-entries';
import { type Polis, placesOf, polisesOf, recordsOf } from './day-places';

/** Что стоит в местах итогов сейчас. */
export type StandingNow = {
  readonly deals: readonly Deal[];
  readonly entries: readonly BareEntry[];
  /** Записи того же промежутка, что стоят там же, а в итог не вошли. */
  readonly missed: (summary: DaySummaryAr) => DayRecord[];
};

/** Дела с этими id; не названо ни одного — соседа не спрашиваем. */
export async function dealsById(ask: Ask, ids: Iterable<string>) {
  const projectIds = [...new Set(ids)];
  if (projectIds.length === 0) return ok<Deal[]>([]);
  return ask(ListDealsUcDef, { projectIds });
}

/**
 * Места итогов, как всё стоит теперь: цель могли передать, а внутрь — внести
 * новое. Один раз на все итоги ответа, сколько бы дней их ни было.
 */
export async function standingNow(
  sources: Sources,
  polises: readonly Polis[],
  summaries: readonly DaySummaryAr[],
) {
  const [first, ...others] = summaries.map(({ period }) => period);
  if (!first) {
    return ok<StandingNow>({ deals: [], entries: [], missed: () => [] });
  }
  const { ask } = sources;
  const goalIds = summaries.flatMap(({ place }) => place.goalId ?? []);
  const goals = await dealsById(ask, goalIds);
  if (!goals.ok) return goals;
  const goalNow = new Map(goals.value.map((deal) => [deal.projectId, deal]));
  /** Цель с тех пор стала проектом — её место занял его полис. */
  const placeNow = ({ polisId, goalId }: PlaceRef): PlaceRef => {
    const deal = goalNow.get(goalId ?? '');
    if (!deal) return { polisId, goalId };
    const { ownPolisId } = deal;
    return { polisId: deal.polisId, goalId: ownPolisId ? undefined : goalId };
  };

  const inside = new Map<string, Polis>();
  for (const { place } of summaries) {
    const { polisId, goalId } = placeNow(place);
    const polis = polises.find((one) => one.polisId === polisId);
    if (!polis) continue;
    for (const one of goalId ? [polis] : polisesOf(polis, polises)) {
      inside.set(one.polisId, one);
    }
  }
  let deals = await ask(ListDealsUcDef, { polisIds: [...inside.keys()] });
  if (!deals.ok) return deals;
  // Цель стала проектом, а вложенные в неё остались в полисе над ним.
  const left = deals.value
    .filter(({ goals }) => goals)
    .flatMap(({ ownPolisId }) => inside.get(ownPolisId ?? '')?.parentId ?? []);
  const above = polises.filter(
    ({ polisId }) => left.includes(polisId) && !inside.has(polisId),
  );
  if (above.length > 0) {
    for (const polis of above) inside.set(polis.polisId, polis);
    deals = await ask(ListDealsUcDef, { polisIds: [...inside.keys()] });
    if (!deals.ok) return deals;
  }
  const polisIds = [...inside.keys()];
  // Первым — тот, над кем здесь никого: остальные места знают, что над ними.
  const topFirst = [...inside.values()].toSorted(
    (a, b) =>
      Number(inside.has(a.parentId ?? '')) -
      Number(inside.has(b.parentId ?? '')),
  );
  const places = placesOf(topFirst, deals.value);
  const standing = { places, deals: deals.value };
  const about = { polisIds, deals: deals.value };
  const entries = await entriesIn(sources, about, [first, ...others]);
  if (!entries.ok) return entries;

  const tree = new PlaceTree(places);
  const byPeriod = new Map<string, DayRecord[]>();
  const recordsIn = (period: Period) => {
    const key = `${period.from} ${period.to} ${period.timeZone}`;
    const known = byPeriod.get(key);
    const records = known ?? recordsOf(entries.value, standing, period);
    byPeriod.set(key, records);
    return records;
  };
  return ok<StandingNow>({
    ...{ deals: deals.value, entries: entries.value },
    missed: (summary) =>
      summary.missed(recordsIn(summary.period), tree, placeNow(summary.place)),
  });
}

/** Имена полисов и дел; дело, ушедшее отсюда, спрашиваем отдельно. */
export async function placeNames(
  ask: Ask,
  {
    polises,
    deals,
  }: {
    readonly polises: readonly Polis[];
    readonly deals: readonly Deal[];
  },
  goalIds: readonly string[],
) {
  const names = new Map([
    ...polises.map(({ polisId, name }) => [polisId, name] as const),
    ...deals.map(({ projectId, name }) => [projectId, name] as const),
  ]);
  const gone = await dealsById(
    ask,
    goalIds.filter((id) => !names.has(id)),
  );
  if (!gone.ok) return gone;
  for (const { projectId, name } of gone.value) names.set(projectId, name);
  return ok<PlaceNames>(names);
}

/** Имена людей; сервис молчит — без имён. */
export async function peopleNames(ask: Ask, ids: readonly string[]) {
  return PeopleAnswer.names(
    await ask(GetUsersByIdsUcDef, { userIds: [...new Set(ids)] }),
  );
}
