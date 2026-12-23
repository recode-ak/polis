import * as v from 'valibot';

/**
 * Вход действия или чтения: незнакомое поле — отказ, а не молчание. Тексты
 * отказа — для человека; что не так внутри поля, говорит само поле.
 */
export function actionInput<const E extends v.ObjectEntries>(entries: E) {
  const fields = new Map(Object.entries(entries));
  return v.strictObject(entries, ({ path }: v.StrictObjectIssue) => {
    // Путь есть только у отказа о поле: названо лишнее или нет нужного.
    if (!path) return 'Нужен объект с полями действия';
    const field = fields.get(String(path[0].key));
    return field
      ? `Не заполнено: ${v.getDescription(field)}`
      : 'Такого поля нет: какие есть, сказано в описании операции; день и автора записи ставит система';
  });
}
