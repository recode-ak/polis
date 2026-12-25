import type { Timestamp } from 'dmg-core';
import type { ObjectRecord } from './record-words';

/** Объект с историей: в его состоянии — номер последней записи. */
type Numbered = { lastRecord: number };

/**
 * Номер, миг и автор следующей записи объекта. `object` — черновик его
 * состояния: номер в нём сразу занят, поэтому записей подряд может быть
 * несколько.
 */
export function nextRecord(
  object: Numbered,
  by: string,
  at: Timestamp,
): Pick<ObjectRecord, 'no' | 'at' | 'by'> {
  object.lastRecord += 1;
  return { no: object.lastRecord, at, by };
}
