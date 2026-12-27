import { ErrorDef } from 'dmg-core';

/**
 * Почему уведомление не уходит. Человек этого не видит: иначе сказать
 * уведомителю «не слать» нельзя, он пишет отказ в журнал приложения.
 */
export const NoticeErrors = ErrorDef.define('POLIS_NOTICE', {
  OUTDATED: {
    kind: 'conflict',
    label: 'Сообщать уже не о чем',
    description:
      'Пока весть шла, задача изменилась, или человек сделал это сам: сообщение не отправлено.',
  },
});
