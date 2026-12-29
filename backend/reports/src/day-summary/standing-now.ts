import { ListDealsUcDef } from '@polis/domain/projects/contract';
import type { DayRecord, DaySummaryAr, PlaceRef } from '@polis/domain/reports';
import { dayAt, daysAfter, PlaceTree } from '@polis/domain/reports';
import { GetUsersByIdsUcDef } from '@polis/domain/user/contract';
import { PeopleAnswer } from '@polis/kernel';
import { ok } from 'dmg-core';
import type { BareEntry, Deal, PlaceNames } from '../report/report-entries';
import { type Ask, entriesIn, type Period, type Sources } from './day-entries';
import { type Polis, placesOf, polisesOf, recordsOf } from './day-places';

/** Собранное: итог дня или неделя, которой назвали вошедшие записи. */
export type Gathered = Pick<DaySummaryAr, 'place' | 'period' | 'missed'>;

/** Что стоит в местах итогов сейчас. */
export type StandingNow = {
  readonly deals: readonly Deal[];
  readonly entries: readonly BareEntry[];
  /** Записи того же промежутка, что стоят там же, а в итог не вошли. */
  readonly missed: (summary: Gathered) => DayRecord[];
};

/** Дела с этими id; не названо ни одного — соседа не спрашиваем. */
export async function dealsById(ask: Ask, ids: Iterable<string>) {
  const projectIds = [...new Set(ids)];
  if (projectIds.length === 0) return ok<Deal[]>([]);
  return ask(ListDealsUcDef, { projectIds });
}

/** Все полисы и все дела: что где стоит сейчас. */
export type World = {
  readonly polises: readonly Polis[];
  readonly deals: readonly Deal[];
};

/** Все дела. «Проекты» и ради одного читают их все. */
export const dealsOf = (ask: Ask, polises: readonly Polis[]) =>
  ask(ListDealsUcDef, { polisIds: polises.map(({ polisId }) => polisId) });

/**
 * Места итогов, как всё стоит теперь: цель могли передать, а внутрь — внести
 * новое. Записи нужны этих полисов, `polisIds`, и работа по этим делам.
 */
export function standingAround(
  { polises, deals }: World,
  summaries: readonly Pick<Gathered, 'place'>[],
) {
  const goals = new Map(deals.map((deal) => [deal.projectId, deal]));
  /** Цель с тех пор стала проектом — её место занял его полис. */
  const placeNow = ({ polisId, goalId }: PlaceRef): PlaceRef => {
    const deal = goals.get(goalId ?? '');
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
  // Цель стала проектом, а вложенные в неё остались в полисе над ним.
  const left = new Set(
    deals
      .filter(({ goals, ownPolisId }) => goals && inside.has(ownPolisId ?? ''))
      .map(({ ownPolisId }) => inside.get(ownPolisId ?? '')?.parentId),
  );
  for (const polis of polises) {
    if (left.has(polis.polisId)) inside.set(polis.polisId, polis);
  }
  // Первым — тот, над кем здесь никого: остальные места знают, что над ними.
  const topFirst = [...inside.values()].toSorted(
    (a, b) =>
      Number(inside.has(a.parentId ?? '')) -
      Number(inside.has(b.parentId ?? '')),
  );
  const here = deals.filter(({ polisId }) => inside.has(polisId));
  const standing = { places: placesOf(topFirst, here), deals: here };
  const tree = new PlaceTree(standing.places);
  return {
    ...{ polisIds: [...inside.keys()], deals: here },
    /** Чего в итоге нет из этих записей; промежуток разбираем один раз. */
    missedFrom(entries: readonly BareEntry[]): StandingNow['missed'] {
      const own = entries.filter(({ polisId }) => inside.has(polisId));
      const ownOn = Map.groupBy(own, ({ day }) => day);
      const byPeriod = new Map<string, DayRecord[]>();
      const recordsIn = (period: Period) => {
        const key = `${period.from} ${period.to} ${period.timeZone}`;
        const known = byPeriod.get(key);
        const records =
          known ?? recordsOf(nearTo(period, ownOn), standing, period);
        byPeriod.set(key, records);
        return records;
      };
      return (summary) =>
        summary.missed(
          recordsIn(summary.period),
          tree,
          placeNow(summary.place),
        );
    },
  };
}

/**
 * Записи дней промежутка и соседних: день у них — в поясе ответа, а не итога.
 * Без этого год чтения — записи года на каждый его день.
 */
function nearTo(
  { from, to, timeZone }: Period,
  entriesOn: ReadonlyMap<string, readonly BareEntry[]>,
): BareEntry[] {
  const last = daysAfter(dayAt(to, timeZone), 1);
  const found: BareEntry[] = [];
  let day = daysAfter(dayAt(from, timeZone), -1);
  for (; day <= last; day = daysAfter(day, 1)) {
    found.push(...(entriesOn.get(day) ?? []));
  }
  return found;
}

/** То же вместе с записями; один раз на все итоги ответа, сколько бы их ни было. */
export async function standingNow(
  sources: Sources,
  polises: readonly Polis[],
  summaries: readonly DaySummaryAr[],
) {
  const [first, ...others] = summaries.map(({ period }) => period);
  if (!first) {
    return ok<StandingNow>({ deals: [], entries: [], missed: () => [] });
  }
  const deals = await dealsOf(sources.ask, polises);
  if (!deals.ok) return deals;
  const around = standingAround({ polises, deals: deals.value }, summaries);
  const entries = await entriesIn(sources, around, [first, ...others]);
  if (!entries.ok) return entries;
  return ok<StandingNow>({
    ...{ deals: around.deals, entries: entries.value },
    missed: around.missedFrom(entries.value),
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
