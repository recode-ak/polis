import type { Timestamp } from 'dmg-core';
import * as v from 'valibot';

/** Формат, который пишет день как ГГГГ-ММ-ДД; незнакомый пояс — исключение. */
const formatOf = (timeZone: string) =>
  new Intl.DateTimeFormat('sv-SE', {
    ...{ timeZone, year: 'numeric', month: '2-digit', day: '2-digit' },
  });

const isTimeZone = (name: string): boolean => {
  try {
    formatOf(name);
    return true;
  } catch {
    return false;
  }
};

/** Пояс на входе: по нему миг относят к дню. */
export const TimeZoneField = v.pipe(
  v.string(),
  v.check(isTimeZone, 'Незнакомый часовой пояс: нужно имя, как Asia/Oral'),
  v.description('Часовой пояс, имя из базы IANA: Asia/Oral'),
);

/**
 * Какой день, ГГГГ-ММ-ДД, шёл в этом поясе в этот миг. Формат — один на все
 * миги: завести его дороже, чем применить.
 */
export function daysIn(timeZone: string): (at: Timestamp) => string {
  const format = formatOf(timeZone);
  return (at) => format.format(at);
}
