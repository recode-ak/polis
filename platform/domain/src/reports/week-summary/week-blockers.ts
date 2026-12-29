import { ComparedName } from '@polis/kernel';
import type {
  Blocker,
  ComposedSummary,
  EntryRef,
} from '../day-summary/day-summary.state';
import {
  rankedBlockers,
  withoutRepeats,
} from '../day-summary/summary-blockers';
import {
  type DayRecord,
  type PlaceRef,
  placeIdOf,
} from '../day-summary/summary-place';

/** Собранный итог дня: место, за какой день и чем кончился. */
export type SummaryOfDay = PlaceRef &
  Pick<ComposedSummary, 'text' | 'made' | 'blockers' | 'entered'> & {
    readonly id: string;
    readonly day: string;
    /** Конец промежутка: по нему итоги идут по порядку. */
    readonly to: number;
  };

/** Запись недели: над чем работали и мешало ли что-то. */
export type WeekRecord = EntryRef &
  PlaceRef &
  Pick<DayRecord, 'at' | 'topic' | 'blocker'>;

/** Помеха недели; `day` — когда о ней сказали в последний раз. */
export type WeekBlocker = Omit<Blocker, 'maybeCleared'> & {
  readonly day: string;
  /** День, после которого она, возможно, снята; записи нет — решила модель. */
  readonly maybeCleared?:
    | { readonly day: string; readonly entry?: EntryRef }
    | undefined;
};

/**
 * Помехи из итогов дней, дословно, в порядке показа. Сказанное слово в слово о
 * том же — одно, с последним днём. По той же теме в день позже записали без
 * помехи — «возможно, снята». Записи — только вошедшие в эти дни: прочих в
 * неделе нет.
 */
export function weekBlockers(
  days: readonly SummaryOfDay[],
  records: readonly WeekRecord[],
): WeekBlocker[] {
  const said = days.flatMap(({ day, blockers }) =>
    blockers.map(({ maybeCleared: entry, ...blocker }): WeekBlocker => {
      return { ...blocker, day, maybeCleared: entry && { day, entry } };
    }),
  );
  const dayOf = new Map(
    days.flatMap(({ day, entered }) => entered.map(({ id }) => [id, day])),
  );
  const quiet = records
    .flatMap(({ blocker, topic, ...record }) => {
      const day = dayOf.get(record.id);
      return blocker || !topic || !day ? [] : [{ ...record, topic, day }];
    })
    .sort((a, b) => b.at - a.at);
  return rankedBlockers(
    rankedBlockers(said).map((blocker) => {
      const { topic, day, maybeCleared } = blocker;
      if (maybeCleared || topic === undefined) return blocker;
      const name = new ComparedName(topic);
      const by = quiet.find(
        (r) =>
          r.day > day &&
          placeIdOf(r) === placeIdOf(blocker) &&
          name.isSame(r.topic),
      );
      if (!by) return blocker;
      const entry = { kind: by.kind, id: by.id };
      return { ...blocker, maybeCleared: { day: by.day, entry } };
    }),
  );
}

/**
 * Что модель сказала о помехах. Доказательство — день «Д1», «Д2»…, и только
 * позже помехи; пометку с записью он не сменяет: по ней есть куда зайти.
 */
export const judgedWeek = (
  drop: unknown,
  about: {
    readonly blockers: readonly WeekBlocker[];
    readonly asked: number;
    readonly proofs: readonly SummaryOfDay[];
  },
): WeekBlocker[] =>
  withoutRepeats(drop, {
    ...{ ...about, sign: 'Д' },
    cleared: (blocker, { day }) =>
      !blocker.maybeCleared && day > blocker.day
        ? { ...blocker, maybeCleared: { day } }
        : undefined,
  });
