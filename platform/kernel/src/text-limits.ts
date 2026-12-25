import * as v from 'valibot';

/**
 * Предел поверх готового поля, и необязательного, и с `null`: обрезку краёв и
 * описание поле сохраняет. Длина — как её считает строка JavaScript.
 */
function upTo(max: number) {
  const tooLong = `Слишком длинно: можно до ${max} знаков`;
  return <S extends v.GenericSchema<unknown, string | null | undefined>>(
    field: S,
  ) =>
    v.pipe(
      field,
      v.check((text) => (text?.length ?? 0) <= max, tooLong),
    );
}

/**
 * Пределы длины текста, который вводит человек: одна строка — 500 знаков
 * (влезает ссылка), текст в несколько строк — 4000 (сообщение Telegram). Только
 * для входа действий: в схемах хранения и ответов предела нет, и записанное
 * раньше читается всегда.
 */
export const TextLimits = { line: upTo(500), block: upTo(4000) };
