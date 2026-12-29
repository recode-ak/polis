import {
  briefOf,
  type InsidePlaces,
  type PlaceRef,
  type SummaryOfDay,
  type WeekRecord,
  type WeekStory,
  weekBlockers,
  weekRows,
} from '@polis/domain/reports';
import { type Names, placeView } from '../day-summary/summary-view';
import type { BareEntry } from '../report/report-entries';
import { weekIdOf } from '../week-summary/week-id';
import type { PlaceBlocker, PlaceWeek } from './place-weeks';

/** Сколько помех у строки и мимо строк; остальные — числом. */
const ROW_BLOCKERS = 5;

export const blockersView = (
  blockers: readonly PlaceBlocker[],
  { places }: Names,
) =>
  blockers.map(({ polisId, goalId, ...blocker }) => ({
    ...blocker,
    ...placeView(places, polisId, goalId),
  }));

/** Отчёт места целиком. */
export function storyView(week: PlaceWeek, names: Names): WeekStory {
  const { polisId: _polis, goalId: _goal, personId, ...story } = week;
  const { words, blockers = [], moreBlockers, ...about } = story;
  return {
    ...about,
    ...(personId && { person: names.names.person(personId) }),
    words: words && {
      ...words,
      ...(blockers.length > 0 && { blockers: blockersView(blockers, names) }),
      moreBlockers,
    },
  };
}

const firstBlockers = (
  blockers: readonly PlaceBlocker[],
  names: Names,
  more = 0,
) => {
  const first = blockers.slice(0, ROW_BLOCKERS);
  const rest = blockers.length - first.length + more;
  return {
    ...(first.length > 0 && { blockers: blockersView(first, names) }),
    ...(rest > 0 && { moreBlockers: rest }),
  };
};

/** Работа: над чем и что мешало. Своё дело полиса — это сам полис. */
const recordsOf = (
  entries: readonly BareEntry[],
  inside: InsidePlaces,
): WeekRecord[] =>
  entries.flatMap((entry) => {
    const { kind, id, at, work } = entry;
    if (!work) return [];
    const [place = { polisId: entry.polisId }] = inside.lineNow(entry) ?? [];
    return [
      { kind, id, ...place, at, topic: work.topic, blocker: work.blocker },
    ];
  });

type Told = PlaceWeek & Required<Pick<PlaceWeek, 'words'>>;
/** Годится ли в строку: общий и со словами. */
export const isTold = (week: PlaceWeek): week is Told =>
  week.personId === undefined && week.words !== undefined;

/**
 * Строки компании или подразделения за обработанную неделю: `weeks` — отчёты
 * мест внутри, `entries` — все записи недели, `days` — итоги её дней. Ни строк,
 * ни записей — нечего.
 */
export function rowsStory(
  { place, from, to }: { place: PlaceRef; from: string; to: string },
  {
    weeks,
    entries,
    days,
    inside,
  }: {
    readonly weeks: readonly PlaceWeek[];
    readonly entries: readonly BareEntry[];
    readonly days: readonly SummaryOfDay[];
    readonly inside: InsidePlaces;
  },
  names: Names,
): WeekStory | undefined {
  const { rows, more, isUnder } = weekRows(
    weeks.filter(isTold),
    inside,
    (at) => names.places.get(at.goalId ?? at.polisId) ?? '',
  );
  const other = entries.filter((entry) => !isUnder(inside.lineNow(entry)));
  const aside = weekBlockers(days, recordsOf(entries, inside)).filter(
    (blocker) => !isUnder(inside.lineNow(blocker)),
  );
  const shown = rows.length > 0 ? rows.map(({ week }) => week) : other;
  if (shown.length === 0) return undefined;
  return {
    ...{ id: weekIdOf(place, to), from, to, made: 'rows' },
    at: Math.max(...shown.map(({ at }) => at)),
    rows: rows.map(({ place: at, week }) => {
      const { made, words, standing, blockers = [], moreBlockers } = week;
      return {
        ...{ ...placeView(names.places, at.polisId, at.goalId), made },
        brief: briefOf({ text: words?.text ?? '', made }),
        ...firstBlockers(blockers, names, moreBlockers),
        standing,
      };
    }),
    ...(more > 0 && { moreRows: more }),
    ...(other.length > 0 && {
      other: { count: other.length, ...firstBlockers(aside, names) },
    }),
  };
}
