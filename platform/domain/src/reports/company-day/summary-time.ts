import type { Timestamp } from 'dmg-core';

/** Час, в который у компании кончается один итог дня и начинается следующий. */
export type SummaryTime = { readonly hour: number; readonly timeZone: string };

/** Час, пока компания не назвала свой (275). */
export const DEFAULT_SUMMARY_TIME: SummaryTime = {
  hour: 5,
  timeZone: 'Asia/Oral',
};

/**
 * Миг, когда в этот день, ГГГГ-ММ-ДД, пробил час. Часы перевели, и часа нет —
 * первый миг после него; он дважды — первый.
 */
function momentOf(day: string, { hour, timeZone }: SummaryTime): Timestamp {
  return Temporal.PlainDate.from(day)
    .toPlainDateTime({ hour })
    .toZonedDateTime(timeZone, { disambiguation: 'compatible' })
    .epochMilliseconds;
}

const daysAfter = (day: string, days: number): string =>
  Temporal.PlainDate.from(day).add({ days }).toString();

const dayAt = (at: Timestamp, timeZone: string): string =>
  Temporal.Instant.fromEpochMilliseconds(at)
    .toZonedDateTimeISO(timeZone)
    .toPlainDate()
    .toString();

/** Первая граница строго позже `at`: от неё же ищут следующую, и они встык. */
export function nextBoundary(at: Timestamp, time: SummaryTime): Timestamp {
  const day = dayAt(at, time.timeZone);
  const today = momentOf(day, time);
  return today > at ? today : momentOf(daysAfter(day, 1), time);
}

/** Последняя граница не позже `at`. */
export function lastBoundary(at: Timestamp, time: SummaryTime): Timestamp {
  const day = dayAt(at, time.timeZone);
  const today = momentOf(day, time);
  return today <= at ? today : momentOf(daysAfter(day, -1), time);
}

/** За какой день итог с концом `to`: час до полудня — вчерашний. */
export function dayOfSummary(to: Timestamp, time: SummaryTime): string {
  const day = dayAt(to, time.timeZone);
  return time.hour < 12 ? daysAfter(day, -1) : day;
}

/**
 * К какому мигу отнести отчёт: к мигу записи, но в пределах названного в нём
 * дня. Записан после него — к последнему мигу, до него — к первому.
 */
export function momentOfReport(
  day: string,
  at: Timestamp,
  timeZone: string,
): Timestamp {
  const start = momentOf(day, { hour: 0, timeZone });
  const end = momentOf(daysAfter(day, 1), { hour: 0, timeZone });
  return Math.min(Math.max(at, start), end - 1);
}
