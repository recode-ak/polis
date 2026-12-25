import { F } from 'dmg-core';
import * as v from 'valibot';

/**
 * Общие поля записи истории: номер и день ставит сам объект. Автор — человек
 * (`by`) или приложение (`app`); есть ровно одно из двух.
 */
export const RecordFields = {
  no: F.int('Номер записи в истории'),
  at: F.timestamp('записи'),
  by: v.pipe(
    v.optional(F.uuid('автора записи')),
    v.description(
      'Кто записал, человек; нет — записало приложение, его называет app',
    ),
  ),
  app: v.pipe(
    v.optional(F.string('Имя приложения')),
    v.description(
      'Какое приложение записало само; нет — записал человек, его называет by',
    ),
  ),
};
