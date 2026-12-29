import {
  briefOf,
  type InsidePlaces,
  type PlaceRef,
  type WeekStory,
  weekRows,
} from '@polis/domain/reports';
import { type Names, placeView } from '../day-summary/summary-view';
import type { BareEntry } from '../report/report-entries';
import { weekIdOf } from '../week-summary/week-id';
import type { PlaceBlocker, PlaceWeek } from './place-weeks';

/** Сколько помех у строки; остальные — числом. */
const ROW_BLOCKERS = 5;

const blockersView = (blockers: readonly PlaceBlocker[], { places }: Names) =>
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

type Told = PlaceWeek & Required<Pick<PlaceWeek, 'words'>>;
/** Годится ли в строку: общий и со словами. */
export const isTold = (week: PlaceWeek): week is Told =>
  week.personId === undefined && week.words !== undefined;

/**
 * Строки компании или подразделения за обработанную неделю: `weeks` — отчёты
 * мест внутри, `entries` — все записи недели. Ни строк, ни записей — нечего.
 */
export function rowsStory(
  { place, from, to }: { place: PlaceRef; from: string; to: string },
  {
    weeks,
    entries,
    inside,
  }: {
    readonly weeks: readonly PlaceWeek[];
    readonly entries: readonly BareEntry[];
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
  const shown = rows.length > 0 ? rows.map(({ week }) => week) : other;
  if (shown.length === 0) return undefined;
  return {
    ...{ id: weekIdOf(place, to), from, to, made: 'rows' },
    at: Math.max(...shown.map(({ at }) => at)),
    rows: rows.map(({ place: at, week }) => {
      const { made, words, standing, blockers = [], moreBlockers = 0 } = week;
      const first = blockers.slice(0, ROW_BLOCKERS);
      const rest = blockers.length - first.length + moreBlockers;
      return {
        ...{ ...placeView(names.places, at.polisId, at.goalId), made },
        brief: briefOf({ text: words?.text ?? '', made }),
        ...(first.length > 0 && { blockers: blockersView(first, names) }),
        ...(rest > 0 && { moreBlockers: rest }),
        standing,
      };
    }),
    ...(more > 0 && { moreRows: more }),
    ...(other.length > 0 && { other: { count: other.length } }),
  };
}
