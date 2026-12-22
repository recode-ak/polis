/**
 * Знаки, которых человек не видит: по стандарту Юникода не рисуются
 * (`Default_Ignorable_Code_Point`), служебные (`Cf`) и пустая клетка Брайля.
 */
const INVISIBLE = /[\p{Default_Ignorable_Code_Point}\p{Cf}\u2800]/gu;

/**
 * Невидимые знаки в тексте человека — одно место для полей и сравнений. Сам
 * такой знак не ошибка: из них собраны эмодзи; но смысла он тексту не даёт.
 */
export const InvisibleChars = {
  strip: (text: string): string => text.replace(INVISIBLE, ''),
};
