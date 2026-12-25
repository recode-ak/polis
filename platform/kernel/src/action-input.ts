import * as v from 'valibot';

/**
 * Вход действия или чтения: незнакомое поле — отказ, а не молчание. Своих слов
 * нет: что не заполнено и чего не бывает, говорит ядро, что не так внутри
 * поля — само поле.
 */
export function actionInput<const E extends v.ObjectEntries>(entries: E) {
  return v.strictObject(entries);
}
