import { F } from 'dmg-core';
import { SocketDef } from 'dmg-ui';
import * as v from 'valibot';

/**
 * Место «вид задачи»: приложение приносит карточку вклада под именем вида, с
 * которым открывает задачи. Вернула карточка «нечего решать» — задачи человек
 * не видит: дело уже решено, просто polis о том ещё не узнал.
 */
export const TaskKindSocketDef = SocketDef.define({
  name: 'taskKind',
  label: 'Вид задачи',
  description: 'Карточка задачи приложения на экране «На мне».',
  given: v.object({
    key: v.pipe(v.string(), v.description('Ключ задачи у приложения')),
    refs: v.pipe(
      v.record(v.string(), v.string()),
      v.description('Что приложение положило для своего экрана'),
    ),
    since: F.timestamp('с которого задача ждёт'),
    expiresAt: v.pipe(
      v.optional(F.timestamp('конца')),
      v.description('Когда задача потеряет смысл; нет — не назван'),
    ),
  }),
  take: v.object({}),
  texts: {
    title: {
      label: 'Что сделать',
      description: 'Первая строка карточки.',
      required: true,
    },
    lines: { label: 'Сведения', description: 'По строке.', many: true },
    facts: { label: 'Факты', description: 'По строке.', many: true },
    notice: {
      label: 'Новая задача',
      description: 'Строка уведомления; нет — «что сделать».',
    },
  },
  variants: 'any',
});
