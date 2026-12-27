import type { Timestamp } from 'dmg-core';
import type { ObjectRecord } from './record-words';

/** Объект с историей: в его состоянии — номер последней записи. */
type Numbered = { lastRecord: number };

/** Автор записи: id человека или приложение, которое сделало это само. */
export type Author = string | { readonly app: string };

/** Автор, каким его хранят: у человека — `by`, у приложения — `app`. */
export const authorFields = (by: Author): { by: string } | { app: string } =>
  typeof by === 'string' ? { by } : { app: by.app };

/**
 * Номер, миг и автор следующей записи объекта. `object` — черновик его
 * состояния: номер в нём сразу занят, поэтому записей подряд может быть
 * несколько.
 */
export function nextRecord(
  object: Numbered,
  by: Author,
  at: Timestamp,
): Pick<ObjectRecord, 'no' | 'at' | 'by' | 'app'> {
  object.lastRecord += 1;
  return { no: object.lastRecord, at, ...authorFields(by) };
}
