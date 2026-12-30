import { F } from 'dmg-core';
import * as v from 'valibot';

/** Сколько значений называют в одном условии. */
const LIST_MAX = 100;

export const namedUpTo = <S extends v.GenericSchema>(item: S) =>
  v.pipe(v.array(item), v.maxLength(LIST_MAX, 'Не больше 100 за раз'));

/** Необязательное условие «один из этих». */
export const idsOf = (whose: string) => v.optional(namedUpTo(F.uuid(whose)));
