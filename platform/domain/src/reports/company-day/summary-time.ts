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
export function momentOf(
  day: string,
  { hour, timeZone }: SummaryTime,
): Timestamp {
  return Temporal.PlainDate.from(day)
    .toPlainDateTime({ hour })
    .toZonedDateTime(timeZone, { disambiguation: 'compatible' })
    .epochMilliseconds;
}

export const daysAfter = (day: string, days: number): string =>
  Temporal.PlainDate.from(day).add({ days }).toString();

/** Какой день, ГГГГ-ММ-ДД, в этом поясе. */
export const dayAt = (at: Timestamp, timeZone: string): string =>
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

/** Промежуток итога, `[from, to)`, и час, по которому он кончился. */
export type SummaryWindow = SummaryTime & {
  readonly from: Timestamp;
  readonly to: Timestamp;
};

const HOUR_MS = 3_600_000;
/** Сколько ждём модель; минута — разброс между прогонами: они раз в час. */
const PATIENCE_MS = 3 * HOUR_MS - 60_000;
/** Через сколько после своего часа собрано наверняка: терпение и запас. */
export const GATHERED_WITHIN_MS = 3.5 * HOUR_MS;

/** Сборку начали в `startedAt`, и ждать модель дальше нельзя. */
export const isPatienceOver = (
  startedAt: Timestamp | undefined,
  now: Timestamp,
): boolean => startedAt !== undefined && now - startedAt >= PATIENCE_MS;

/** Сколько дней догоняем после простоя; старше — пропускаем. */
const CATCH_UP_DAYS = 3;

/**
 * Промежуток, который собирают следующим: встык с собранным, `upTo`, но не
 * старше трёх дней. Ещё не собирали — от прошедшей границы: прошлого не
 * поднимаем.
 */
export function windowAfter(
  upTo: Timestamp | undefined,
  now: Timestamp,
  time: SummaryTime,
): SummaryWindow {
  const { hour, timeZone } = time;
  const last = lastBoundary(now, time);
  let oldest = last;
  for (let day = 0; day < CATCH_UP_DAYS; day++) {
    oldest = lastBoundary(oldest - 1, time);
  }
  const from = upTo === undefined ? last : Math.max(upTo, oldest);
  return { from, to: nextBoundary(from, time), hour, timeZone };
}

/** Час до полудня закрывает вчерашний день, а не свой. */
export const closesYesterday = (hour: number): boolean => hour < 12;

/** Когда закрывается итог за этот день, ГГГГ-ММ-ДД. */
export const endOfSummary = (day: string, time: SummaryTime): Timestamp =>
  momentOf(closesYesterday(time.hour) ? daysAfter(day, 1) : day, time);

/** За какой день итог с концом `to`. */
export function dayOfSummary(to: Timestamp, time: SummaryTime): string {
  const { hour, timeZone } = time;
  if (closesYesterday(hour)) return daysAfter(dayAt(to, timeZone), -1);
  // Последний миг, а не граница: 23 часов весной в Гренландии нет, и граница
  // встаёт на полночь — уже в следующем дне.
  return dayAt(to - 1, timeZone);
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

/** «2027-01-11 14:05»: день нужен, итог переходит через полночь. */
export const clockAt = (at: Timestamp, timeZone: string): string =>
  Temporal.Instant.fromEpochMilliseconds(at)
    .toZonedDateTimeISO(timeZone)
    .toPlainDateTime()
    .toString({ smallestUnit: 'minute' })
    .replace('T', ' ');
