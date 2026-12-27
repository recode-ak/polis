import { CoreErrors } from 'dmg-core';

/** polis не ответил: платформа сама добавит «Повторить» и «В начало». */
export const UNAVAILABLE = {
  [CoreErrors.SERVICE_UNAVAILABLE.code]:
    'Задачи временно недоступны. Попробуй чуть позже.',
};

/** Действия, одинаковые на всех экранах. */
export const PREVIOUS = {
  label: '« Пред.',
  description: 'Предыдущая страница.',
} as const;
export const NEXT = {
  label: 'След. »',
  description: 'Следующая страница.',
} as const;
export const LEAVE = {
  label: 'В начало',
  description: 'Уйти к началу приложения.',
} as const;
export const LEFT = {
  label: 'В начало',
  description: 'Человек ушёл к началу.',
  note: false,
} as const;
