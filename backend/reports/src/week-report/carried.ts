import {
  type AwaitedWeek,
  type InsidePlaces,
  type PlaceRef,
  placeIdOf,
  type WeekSummaryAr,
} from '@polis/domain/reports';
import { type Inside, whoseInside } from '../report/place-inside';
import type { PlaceBlocker } from './place-weeks';

/** Сколько перенесённых помех видно. */
const MAX_CARRIED = 20;

/** Что смотрим о каждом месте, прежде чем перенести его помеху. */
type Known = {
  readonly inside: Inside;
  /** Собранные недели мест внутри: и те, что были до спрошенных. */
  readonly gathered: readonly WeekSummaryAr[];
  readonly isMarked: (place: PlaceRef) => boolean;
  /** День закрытия цели или полиса. */
  readonly closedOn: (place: PlaceRef) => string | undefined;
};

/**
 * Живые помехи мест, у которых неделя прошла без дел, — из последнего собранного
 * отчёта каждого. У компании и подразделения — всех проектов и целей внутри, у
 * проекта и цели — только его самого. Поздние раньше.
 */
export function carriedInto(
  { from, to }: AwaitedWeek,
  /** Где в эту неделю что-то было: запись или отчёт. */
  busy: readonly PlaceRef[],
  { inside, gathered, isMarked, closedOn }: Known,
  /** Есть — у места строки; нет — оно говорит только о себе. */
  places: InsidePlaces | undefined,
): PlaceBlocker[] {
  const { goal, polis, world } = inside;
  const polisOf = new Map(
    world.deals.map(({ projectId, ownPolisId }) => [projectId, ownPolisId]),
  );
  /** Проект, который был целью, — одно место. */
  const idOf = (place: PlaceRef) =>
    polisOf.get(place.goalId ?? '') ?? placeIdOf(place);
  if (!places && busy.length > 0) return [];
  const { polisIds, goalIds } = whoseInside(inside);
  const here = new Set(
    places ? [...polisIds, ...goalIds] : [goal?.projectId ?? polis.polisId],
  );
  const busyIds = new Set(
    busy.flatMap((place) => places?.lineNow(place)?.map(placeIdOf) ?? []),
  );
  const isOver = (place: PlaceRef) => {
    const closed = closedOn(place);
    return isMarked(place) || (closed !== undefined && closed <= to);
  };

  const last = new Map<string, WeekSummaryAr>();
  for (const week of gathered) {
    const id = idOf(week.place);
    if (week.to >= from || !here.has(id) || busyIds.has(id)) continue;
    if (week.to > (last.get(id)?.to ?? '')) last.set(id, week);
  }
  const live = [...last.values()].flatMap((week) =>
    isOver(week.place)
      ? []
      : week.liveBlockers.filter((blocker) => !isOver(blocker)),
  );
  const once = new Map<string, (typeof live)[number]>();
  for (const blocker of live.toSorted((a, b) => b.at - a.at)) {
    const key = JSON.stringify([idOf(blocker), blocker.topic, blocker.text]);
    if (!once.has(key)) once.set(key, blocker);
  }
  return [...once.values()]
    .slice(0, MAX_CARRIED)
    .map(({ at: _at, maybeCleared: _cleared, ...blocker }) => blocker);
}
