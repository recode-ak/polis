import { CoreErrors, type DomainError, ErrorDef } from 'dmg-core';

/**
 * Экран не прочёлся: polis отказал кодом, которого приложение не знает. Для
 * экранов с действиями. Их `catches` общий для чтения и отправки, поэтому слова
 * о чтении несёт сама ошибка, а в `catches` её нет: на отправку человек слышит
 * слова платформы, и форма с написанным остаётся.
 */
export const UnreadErrors = ErrorDef.define('POLIS_TASKS', {
  TASK_UNREAD: {
    kind: 'conflict',
    label: 'Задача сейчас не открывается. Попробуй позже.',
    description: 'Поручение не прочлось: незнакомый отказ polis.',
  },
  PLACE_UNREAD: {
    kind: 'conflict',
    label: 'Сейчас не открывается. Попробуй позже.',
    description: 'Полисы или люди не прочлись: незнакомый отказ polis.',
  },
  REPORT_UNREAD: {
    kind: 'conflict',
    label: 'Запись сейчас не открывается. Попробуй позже.',
    description: 'Отчёт не прочёлся: незнакомый отказ polis.',
  },
});

/** Незнакомый отказ чтения — словами экрана; код polis уже в логе приложения. */
export const unreadAs = (
  error: DomainError,
  own: (typeof UnreadErrors)[keyof typeof UnreadErrors],
): DomainError =>
  error.code === CoreErrors.SERVICE_REFUSED.code ? own.make() : error;
