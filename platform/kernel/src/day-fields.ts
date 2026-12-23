import * as v from 'valibot';

const NO_DAY = 'Нужен день в виде ГГГГ-ММ-ДД';

/**
 * Есть ли такой день в календаре. Разбор даты переносит 30 февраля на март,
 * поэтому день сверяется с тем, что из него получилось.
 */
function isDay(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

/** Календарный день строкой `ГГГГ-ММ-ДД`: у срока нет ни часа, ни пояса. */
function day(label: string) {
  return v.pipe(
    v.string(NO_DAY),
    v.description(`${label}, день в виде ГГГГ-ММ-ДД`),
    v.check(isDay, NO_DAY),
  );
}

/** Поля дня, который называет человек; миг события — `F.timestamp`. */
export const DayFields = { day };
