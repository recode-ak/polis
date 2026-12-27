/**
 * Что из названного и правда новое и что было на его месте; всё прежнее —
 * `undefined`. Поля, которого нет, в `now` — `null`.
 */
export function renewal<T extends object>(said: Partial<T>, now: T) {
  const changed: Partial<T> = {};
  const was: Partial<T> = {};
  for (const field of Object.keys(now) as (keyof T)[]) {
    if (said[field] === undefined || said[field] === now[field]) continue;
    changed[field] = said[field];
    was[field] = now[field];
  }
  return Object.keys(changed).length > 0 ? { changed, was } : undefined;
}
