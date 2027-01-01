import {
  type AwaitedWeek,
  daysAfter,
  type InsidePlaces,
  type LiveBlocker,
  type PlaceRef,
  placeIdOf,
  shortOf,
  type WeekSummaryAr,
} from '@polis/domain/reports';
import { type Inside, whoseInside } from '../report/place-inside';
import type { PlaceBlocker } from './place-weeks';

/** Сколько перенесённых помех видно. */
const MAX_CARRIED = 20;

/** Что смотрим о месте, прежде чем перенести его помеху. */
type Known = {
  readonly inside: Inside;
  readonly isMarked: (place: PlaceRef) => boolean;
  /** День закрытия цели или полиса. */
  readonly closedOn: (place: PlaceRef) => string | undefined;
  /** Есть — у места строки; нет — оно говорит только о себе. */
  readonly places: InsidePlaces | undefined;
};
/** Запись или отчёт за неделю: где и какой день, у отчёта — последний. */
export type Happened = PlaceRef & { readonly day: string };

/**
 * Живые помехи мест, у которых неделя прошла без дел, — из последнего собранного
 * отчёта каждого, если и после него дел не было. У компании и подразделения —
 * всех проектов и целей внутри, у проекта и цели — только его самого.
 */
export class Carried {
  /** Проект, который был целью, — одно место. */
  private readonly polisOf: ReadonlyMap<string, string | undefined>;
  private readonly here: ReadonlySet<string>;

  constructor(private readonly known: Known) {
    const { inside, places } = known;
    const { goal, polis, world } = inside;
    this.polisOf = new Map(
      world.deals.map(({ projectId, ownPolisId }) => [projectId, ownPolisId]),
    );
    const { polisIds, goalIds } = whoseInside(inside);
    this.here = new Set(
      places ? [...polisIds, ...goalIds] : [goal?.projectId ?? polis.polisId],
    );
  }

  /**
   * Дни между последним отчётом с живой помехой и первой из спрошенных недель:
   * были ли в них дела, по самим неделям не видно. Встык или нести нечего —
   * ничего. `whose` — чьи записи смотреть.
   */
  gapBefore(first: AwaitedWeek | undefined, earlier: readonly WeekSummaryAr[]) {
    if (!first || first.gatherAt) return undefined;
    const hanging = [...this.lastBefore(first.from, earlier)].filter(
      ([, week]) =>
        daysAfter(week.to, 1) < first.from &&
        this.liveOf(week, first).length > 0,
    );
    const [since] = hanging.map(([, { to }]) => to).toSorted();
    if (!since) return undefined;
    const ids = new Set(hanging.map(([id]) => id));
    const isUnder = (place: PlaceRef) =>
      this.lineOf(place).some((id) => ids.has(id));
    const { polises, deals } = this.known.inside;
    const about = deals.filter(({ projectId: goalId, polisId }) =>
      isUnder({ polisId, goalId }),
    );
    return {
      ...{ from: daysAfter(since, 1), to: daysAfter(first.from, -1) },
      whose: {
        polisIds: polises
          .map(({ polisId }) => polisId)
          .filter((polisId) => isUnder({ polisId })),
        goalIds: about.map(({ projectId }) => projectId),
        deals: about,
      },
    };
  }

  /** Что перенести в эти недели; поздние раньше. */
  into(
    /** Собранные недели мест внутри: и те, что были до спрошенных. */
    gathered: readonly WeekSummaryAr[],
    happened: readonly Happened[],
  ): (week: AwaitedWeek) => PlaceBlocker[] {
    const daysAt = new Map<string, Set<string>>();
    for (const { day, ...place } of happened) {
      for (const id of this.lineOf(place)) {
        daysAt.set(id, (daysAt.get(id) ?? new Set()).add(day));
      }
    }
    return (week) => {
      const live = [...this.lastBefore(week.from, gathered)].flatMap(
        ([id, last]) => {
          const days = [...(daysAt.get(id) ?? [])];
          const isBusy = days.some((day) => day > last.to && day <= week.to);
          return isBusy ? [] : this.liveOf(last, week);
        },
      );
      return this.shown(live);
    };
  }

  /** У помех из дел мига нет: они уже по порядку. */
  private shown(live: readonly LiveBlocker[]): PlaceBlocker[] {
    const once = new Map<string, LiveBlocker>();
    for (const blocker of live.toSorted((a, b) => (b.at ?? 0) - (a.at ?? 0))) {
      const { topic, text } = blocker;
      const key = JSON.stringify([this.idOf(blocker), topic, text]);
      if (!once.has(key)) once.set(key, blocker);
    }
    return [...once.values()]
      .slice(0, MAX_CARRIED)
      .map(({ text, topic, polisId, goalId, day }) =>
        shortOf({ text, topic, polisId, goalId, day }),
      );
  }

  private idOf(place: PlaceRef): string {
    return this.polisOf.get(place.goalId ?? '') ?? placeIdOf(place);
  }

  /** Место и всё над ним; о себе говорит одно — всё внутри о нём. */
  private lineOf(place: PlaceRef): readonly string[] {
    const { places } = this.known;
    return places
      ? (places.lineNow(place) ?? []).map(placeIdOf)
      : [...this.here];
  }

  /** Последний отчёт каждого места до этого дня; тихая неделя не дело. */
  private lastBefore(from: string, gathered: readonly WeekSummaryAr[]) {
    const last = new Map<string, WeekSummaryAr>();
    for (const week of gathered) {
      const id = this.idOf(week.place);
      if (week.isQuiet || week.to >= from || !this.here.has(id)) continue;
      if (week.to > (last.get(id)?.to ?? '')) last.set(id, week);
    }
    return last;
  }

  /** Живые помехи отчёта, о которых к концу недели ещё есть что говорить. */
  private liveOf(week: WeekSummaryAr, { to }: AwaitedWeek) {
    const isOver = (place: PlaceRef) => {
      const closed = this.known.closedOn(place);
      const isClosed = closed !== undefined && closed <= to;
      return isClosed || this.known.isMarked(place);
    };
    return isOver(week.place)
      ? []
      : week.liveBlockers.filter((blocker) => !isOver(blocker));
  }
}
