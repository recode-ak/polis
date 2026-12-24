import { ErrorDef, F } from 'dmg-core';
import * as v from 'valibot';

/** Отметки файла — и в ответе приёма, и в его отказе. */
export const MarkFields = {
  kept: F.int(
    'Докуда файл записан, байт от начала. Меньше длины файла — последний ход ещё идёт или слать есть что',
  ),
  next: F.int('С какого байта слать следующую часть'),
};

export const SessionErrors = ErrorDef.define('SESSION', {
  WRONG_FROM: {
    kind: 'conflict',
    label: 'Часть не с того места',
    description:
      'Файл записан не до этого места: часть не взята, ничего не изменилось. Шлите с байта next; у файла, которого polis не знает, это 0.',
    payload: v.object(MarkFields),
  },
  CHUNK_NOT_FOUND: {
    kind: 'not_found',
    label: 'Куска нет',
    description: 'В этой сессии нет куска с таким номером.',
    payload: v.object({ workId: F.uuid('куска') }),
  },
});
