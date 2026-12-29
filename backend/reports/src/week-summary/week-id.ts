import { type PlaceRef, placeIdOf } from '@polis/domain/reports';

/**
 * Id недели места — из него и последнего дня: он известен заранее, а второй
 * раз тот же отчёт не запишется. Такой же — у строк компании.
 */
export const weekIdOf = (place: PlaceRef, to: string): string =>
  Bun.randomUUIDv5(to, placeIdOf(place));
