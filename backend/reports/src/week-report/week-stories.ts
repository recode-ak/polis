import {
  briefOf,
  type InsidePlaces,
  type PlaceRef,
  projectRowOf,
  rowHeadOf,
  type SummaryOfDay,
  type WeekStory,
  weekBlockers,
  weekRows,
} from '@polis/domain/reports';
import { deedsView, rowView } from '../day-summary/deeds-view';
import { type Names, placeView } from '../day-summary/summary-view';
import type { BareEntry } from '../report/report-entries';
import { weekIdOf } from '../week-summary/week-id';
import type { Desk } from './company-now';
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
  const { words, blockers = [], moreBlockers, deeds, ...about } = story;
  return {
    ...about,
    deeds: deeds && deedsView(deeds, names),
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

/** Годится ли в строку: общий и не стёртый. */
export const isTold = ({ personId, words, deeds }: PlaceWeek): boolean =>
  personId === undefined && (words ?? deeds) !== undefined;

/** Строка места: из дел — они, словами — их начало. */
function rowOf(at: PlaceRef, week: PlaceWeek, names: Names) {
  const { made, deeds, standing, state, current } = week;
  if (deeds) {
    return { ...rowView(projectRowOf(at, standing?.due, deeds), names), made };
  }
  const { words, blockers = [], moreBlockers } = week;
  const head = state ? rowHeadOf(at, { state, current }) : at;
  return {
    ...{ ...rowView(head, names), made, standing },
    brief: briefOf({ text: words?.text ?? '', made }),
    ...firstBlockers(blockers, names, moreBlockers),
  };
}

/** Что мимо строк: у недели из дел — «Текущие», у прежней — итоги её дней. */
type Aside =
  | { readonly desk: Desk; readonly days?: undefined }
  | { readonly days: readonly SummaryOfDay[]; readonly desk?: undefined };

/**
 * Строки компании или подразделения за обработанную неделю: `weeks` — отчёты
 * мест внутри, `entries` — все записи недели. Ни строк, ни записей, ни открытых
 * задач — нечего.
 */
export function rowsStory(
  { place, from, to }: { place: PlaceRef; from: string; to: string },
  {
    weeks,
    entries,
    inside,
    desk,
    days = [],
  }: {
    readonly weeks: readonly PlaceWeek[];
    readonly entries: readonly BareEntry[];
    readonly inside: InsidePlaces;
  } & Aside,
  names: Names,
): WeekStory | undefined {
  const told = weeks.filter(isTold);
  const { rows, more, steps, isUnder } = weekRows(
    told,
    inside,
    (at) => names.places.get(at.goalId ?? at.polisId) ?? '',
    desk !== undefined,
  );
  const isOnDesk = (entry: BareEntry) => desk?.holds(entry) ?? false;
  const other = entries.filter(
    (entry) => !isOnDesk(entry) && !isUnder(inside.lineNow(entry)),
  );
  const blockers = weekBlockers(days).filter(
    (blocker) => !isUnder(inside.lineNow(blocker)),
  );
  const outside = desk?.outside;
  if (rows.length + other.length === 0 && !outside) return undefined;
  const shown =
    rows.length > 0
      ? rows.map(({ week }) => week)
      : [...entries.filter(isOnDesk), ...other];
  // Отчётов нет — неделю могли и не собрать: тихая, лишь когда собирать нечего.
  const isStill =
    told.length > 0 ? told.every((one) => one.quiet) : !desk?.hadDeals;
  const isQuiet = desk && isStill && !outside?.count && !other.length;
  return {
    ...{ id: weekIdOf(place, to), from, to, made: 'rows' },
    // Одни открытые задачи — такими они были к концу недели.
    at:
      shown.length > 0
        ? Math.max(...shown.map(({ at }) => at))
        : (desk?.endsAt ?? 0),
    ...(isQuiet && { quiet: true }),
    rows: rows.map(({ place: at, week }) => rowOf(at, week, names)),
    ...(more > 0 && { moreRows: more }),
    ...(steps && { steps }),
    ...(outside && { outside }),
    ...(other.length > 0 && {
      other: { count: other.length, ...firstBlockers(blockers, names) },
    }),
  };
}
