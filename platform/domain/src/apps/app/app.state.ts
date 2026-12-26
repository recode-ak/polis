import { BaseEntityFields, F } from 'dmg-core';
import * as v from 'valibot';

/** Что о приложении видят другие; `name` — текст: новое имя прочтёт и прежний тег. */
export const AppFields = {
  name: v.pipe(
    F.string('Имя приложения'),
    v.description(
      'Имя приложения: вечное, по нему приложение узнаёт себя. Незнакомое — не ошибка: список растёт',
    ),
  ),
  label: v.pipe(
    F.string('Подпись приложения'),
    v.description('Как звать приложение людям; может смениться'),
  ),
};

export const AppState = v.strictObject({ ...BaseEntityFields, ...AppFields });
export type AppState = v.InferOutput<typeof AppState>;
