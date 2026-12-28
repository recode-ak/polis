/** Имён в одной строке; остальные — числом. */
const MAX_NAMES = 20;

/** Имена через запятую; длинный список сообщение не вместит. */
export const joinNames = (people: readonly string[]): string => {
  const more = people.length - MAX_NAMES;
  const shown = people.slice(0, MAX_NAMES).join(', ');
  return more > 0 ? `${shown} и ещё ${more}` : shown;
};
