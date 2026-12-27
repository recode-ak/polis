import { EventDef, F } from 'dmg-core';
import * as v from 'valibot';
import { AppTaskFields, TaskFields } from './task.state';

const about = {
  app: F.string('Приложение, которому весть'),
  taskId: F.uuid('задачи'),
  polisId: TaskFields.polisId,
};

/**
 * Вести о задаче другим приложениям: только id, слова читатель берёт сам. В
 * «Историю» они не идут: каждая — вслед за своей записью, `TaskEvents`.
 */
export const TaskNoticeEvents = EventDef.define('projects.task', {
  opened: {
    label: 'Задача досталась человеку',
    description:
      'Человека позвали в задачу, а до этого в деле его не было: одна весть — один человек. О том, что взял или назначил себе сам, вести нет, как и о задаче, открытой с quiet. Задачу приложения слышит открывшее её приложение, поручение — хозяин полиса, где она стоит; хозяина нет — нет и вести. До сообщения человеку спроси getTask: пока весть шла, задачу могли закрыть.',
    exposed: true,
    payload: v.object({
      ...about,
      personId: F.uuid('человека, которому досталась'),
      kind: v.pipe(
        v.optional(AppTaskFields.kind),
        v.description('Вид задачи приложения; нет — поручение человека'),
      ),
      key: v.pipe(
        v.optional(AppTaskFields.key),
        v.description('Ключ задачи приложения; нет — поручение человека'),
      ),
      refs: v.pipe(
        v.optional(AppTaskFields.refs),
        v.description('Что нужно экрану приложения; нет — поручение человека'),
      ),
    }),
  },
  settled: {
    label: 'Задача закрыта',
    description:
      'Задача закрыта любым исходом, и самим приложением тоже. Кто закрыл и что сказал — в getTask.',
    exposed: true,
    payload: v.object({
      ...about,
      outcome: v.pipe(
        v.string(),
        v.description(
          'Чем кончилась: done — выполнена, declined — отказались все, expired — истекла, cancelled — отменена, became — стала целью; могут появиться новые',
        ),
      ),
      authorId: v.pipe(
        v.optional(F.uuid('того, кто поставил')),
        v.description('Кто поставил; нет — задача приложения'),
      ),
      kind: v.pipe(
        v.optional(AppTaskFields.kind),
        v.description('Вид задачи приложения; нет — поручение человека'),
      ),
      key: v.pipe(
        v.optional(AppTaskFields.key),
        v.description('Ключ задачи приложения; нет — поручение человека'),
      ),
    }),
  },
  refused: {
    label: 'От поручения отказался один из списка',
    description:
      'Один из списка отказался, а задача ждёт остальных. Отказался последний — весть одна, «закрыта» с исходом declined.',
    exposed: true,
    payload: v.object({
      ...about,
      personId: F.uuid('отказавшегося'),
      authorId: F.uuid('того, кто поставил'),
    }),
  },
});
