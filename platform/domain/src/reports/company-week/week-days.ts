import type { Timestamp } from 'dmg-core';
import {
  closesYesterday,
  daysAfter,
  endOfSummary,
  momentOf,
  type SummaryTime,
} from '../company-day/summary-time';

/** День недели, 1–7 с понедельника, и час, когда складывают её отчёт. */
export type WeekTime = { readonly weekday: number; readonly hour: number };

/** Пока компания не назвала свой: понедельник, 9:00. */
export const DEFAULT_WEEK_TIME: WeekTime = { weekday: 1, hour: 9 };
const SUNDAY = 7;

/** С какого дня действует и каким днём кончается неделя. */
export type WeekRule = { readonly since: string; readonly last: number };

/** Первый и последний день недели, включительно, ГГГГ-ММ-ДД. */
export type WeekDays = { readonly from: string; readonly to: string };

const weekdayOf = (day: string): number =>
  Temporal.PlainDate.from(day).dayOfWeek;

/** Каким днём кончается неделя, пока правил нет или вернули обычное. */
export const lastDayBy = (rules: readonly WeekRule[]): number =>
  rules.at(-1)?.last ?? SUNDAY;

/** Последний день, чей итог закрыт к названному часу; `hour` — час дня. */
export function lastDayOf(time: WeekTime | undefined, hour: number): number {
  if (!time) return SUNDAY;
  const back = Number(closesYesterday(hour)) + Number(hour > time.hour);
  return ((time.weekday - 1 - back + 7) % 7) + 1;
}

/**
 * Неделя дня: до ближайшего последнего, обрезанная началом своего правила и
 * началом следующего. Каждый день — ровно в одной (И57).
 */
export function weekOf(day: string, rules: readonly WeekRule[]): WeekDays {
  const at = rules.findLastIndex(({ since }) => since <= day);
  const [rule, next] = [rules[at], rules[at + 1]];
  const last = rule?.last ?? SUNDAY;
  const to = daysAfter(day, (last - weekdayOf(day) + 7) % 7);
  const from = daysAfter(to, -6);
  return {
    from: rule && rule.since > from ? rule.since : from,
    to: next && next.since <= to ? daysAfter(next.since, -1) : to,
  };
}

/**
 * Когда соберут неделю с последним днём `to`: в названный час, но не раньше,
 * чем закроется её последний день, — час дня могли сдвинуть позже.
 */
export function gatherAt(
  to: string,
  { weekday, hour }: WeekTime,
  day: SummaryTime,
): Timestamp {
  const named = daysAfter(to, (weekday - weekdayOf(to) + 7) % 7);
  const { timeZone } = day;
  return Math.max(momentOf(named, { hour, timeZone }), endOfSummary(to, day));
}
