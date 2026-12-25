import type { PolisAr } from './polis.ar';

/** Что записано с прошлого вопроса: вид записи и её содержание, по порядку. */
export const said = (polis: PolisAr): readonly object[] =>
  polis.pullEvents().map(({ name, payload }) => ({
    kind: name.replace('polis.polis.', ''),
    ...payload,
  }));
