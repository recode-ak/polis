import type { Timestamp } from 'dmg-core';
import type { ObjectRecord } from './record-words';

/** Объект с историей: в его состоянии — номер последней записи. */
type Numbered = { lastRecord: number };

/** Автор записи: id человека или приложение, которое сделало это само. */
export type Author = string | { readonly app: string };

/** Человек: его id, а записал по его поручению агент — ещё и отметка. */
export type PersonAuthor =
  | string
  | { readonly by: string; readonly agent: true };

/** Автор записи о деле: ещё и агент, действующий за человека. */
export type RecordAuthor = Author | PersonAuthor;

/** Id человека, кто бы за него ни записал. */
export const personOf = (by: PersonAuthor): string =>
  typeof by === 'string' ? by : by.by;

/**
 * Автор, каким его хранят в состоянии: у человека — `by`, у приложения — `app`.
 * Отметка агента — только в записи истории: в состоянии прежняя версия её не
 * прочтёт.
 */
export const authorFields = (
  by: RecordAuthor,
): { by: string } | { app: string } =>
  typeof by === 'object' && 'app' in by
    ? { app: by.app }
    : { by: personOf(by) };

/**
 * Номер, миг и автор следующей записи объекта. `object` — черновик его
 * состояния: номер в нём сразу занят, поэтому записей подряд может быть
 * несколько.
 */
export function nextRecord(
  object: Numbered,
  by: RecordAuthor,
  at: Timestamp,
): Pick<ObjectRecord, 'no' | 'at' | 'by' | 'app' | 'agent'> {
  object.lastRecord += 1;
  const mark = typeof by === 'object' && 'agent' in by && { agent: by.agent };
  return { no: object.lastRecord, at, ...authorFields(by), ...mark };
}
