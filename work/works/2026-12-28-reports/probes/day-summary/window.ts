/**
 * Границы итога: миг, когда у компании настал её час. Temporal сам решает, что
 * делать со сменой времени: часа нет — берёт первый после него, час дважды —
 * первый из двух.
 */

export type SummaryTime = { readonly hour: number; readonly timeZone: string };

/** Не названо: 5:00 — слова Нурболата, 275; пояс — предложен. */
export const DEFAULT_TIME: SummaryTime = { hour: 5, timeZone: 'Asia/Oral' };

const zoned = (at: number, zone: string) =>
  Temporal.Instant.fromEpochMilliseconds(at).toZonedDateTimeISO(zone);

/** Миг, когда в этот день, ГГГГ-ММ-ДД, пробил час. */
export function momentOf(day: string, hour: number, zone: string): number {
  const clock = Temporal.PlainTime.from({ hour });
  return Temporal.PlainDate.from(day)
    .toPlainDateTime(clock)
    .toZonedDateTime(zone, { disambiguation: 'compatible' }).epochMilliseconds;
}

/** День в этом поясе; `shift` — через сколько дней. */
export const dayAt = (at: number, zone: string, shift = 0): string =>
  zoned(at, zone).toPlainDate().add({ days: shift }).toString();

/** «2027-01-11 14:05»: день нужен, итог переходит через полночь. */
export const clockAt = (at: number, zone: string): string =>
  zoned(at, zone)
    .toPlainDateTime()
    .toString({ smallestUnit: 'minute' })
    .replace('T', ' ');

/** Первая граница строго после `at`. */
export function nextBoundary(at: number, time: SummaryTime): number {
  const { hour, timeZone } = time;
  const today = momentOf(dayAt(at, timeZone), hour, timeZone);
  return today > at ? today : momentOf(dayAt(at, timeZone, 1), hour, timeZone);
}

/** Последняя граница не позже `at`. */
export function lastBoundary(at: number, time: SummaryTime): number {
  const { hour, timeZone } = time;
  const today = momentOf(dayAt(at, timeZone), hour, timeZone);
  return today <= at
    ? today
    : momentOf(dayAt(at, timeZone, -1), hour, timeZone);
}

/** Чей это день: собрали до полудня — вчерашний, позже — сегодняшний. */
export const dayOfWindow = (to: number, { hour, timeZone }: SummaryTime) =>
  dayAt(to, timeZone, hour < 12 ? -1 : 0);

/**
 * К какому мигу отнести отчёт: день в нём назван словами. Записан в тот же
 * день — миг записи, позже — последний миг названного, раньше — первый.
 */
export function momentOfReport(day: string, at: number, zone: string): number {
  const start = momentOf(day, 0, zone);
  const end = momentOf(
    Temporal.PlainDate.from(day).add({ days: 1 }).toString(),
    0,
    zone,
  );
  return Math.min(Math.max(at, start), end - 1);
}
