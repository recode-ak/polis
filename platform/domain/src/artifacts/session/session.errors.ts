import { ErrorDef, F } from 'dmg-core';
import * as v from 'valibot';

/** Отметки файла — и в ответе приёма, и в его отказе. */
export const MarkFields = {
  kept: F.int(
    'Докуда файл записан, байт от начала. Меньше next — последний ход ещё идёт: после перезапуска polis его пришлют заново отсюда',
  ),
  next: F.int(
    'С какого байта слать следующую часть: всё до него polis уже записал или помнит',
  ),
};

export const SessionErrors = ErrorDef.define('SESSION', {
  WRONG_FROM: {
    kind: 'conflict',
    label: 'Часть не с того места',
    description:
      'Часть начинается не там, где polis остановился: она не взята, ничего не изменилось. Шлите с байта next. У файла, которого polis не знает, это 0; после перезапуска polis — kept, начало незаконченного хода.',
    payload: v.object(MarkFields),
  },
  CHUNK_NOT_FOUND: {
    kind: 'not_found',
    label: 'Куска нет',
    description: 'В этой сессии нет куска с таким номером.',
    payload: v.object({ workId: F.uuid('куска') }),
  },
});
