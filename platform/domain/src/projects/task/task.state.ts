import { TextFields, TextLimits } from '@polis/kernel';
import { BaseEntityFields, F } from 'dmg-core';
import * as v from 'valibot';

/** Поля задачи — для хранения, событий, операций и ответов. */
export const TaskFields = {
  polisId: F.uuid('полиса, где стоит задача'),
  goalId: F.uuid('цели, в которой задача'),
  text: TextFields.line('Что сделать'),
  due: v.pipe(
    v.optional(F.day('Срок')),
    v.description(
      'Срок, день в виде ГГГГ-ММ-ДД, можно и прошедший; нет — не назван',
    ),
  ),
  assigneeId: F.uuid('исполнителя'),
  reason: TextFields.block('Причина'),
};

/** Те же тексты на входе действий: с пределом длины. */
export const TaskInputFields = {
  text: TextLimits.line(TaskFields.text),
  reason: TextLimits.block(TaskFields.reason),
};

/** Открыта ли задача и чем закончена. */
const TaskStanding = F.picklist(
  ['active', 'done', 'declined', 'cancelled'],
  'Состояние задачи: у исполнителя, выполнена, исполнитель отказался, отменена',
);

/** Схема строгая: незнакомое поле останавливает чтение, а не стирается. */
export const TaskState = v.strictObject({
  ...BaseEntityFields,
  polisId: TaskFields.polisId,
  goalId: v.pipe(
    v.optional(TaskFields.goalId),
    v.description('Цель этого полиса; нет — в «Текущих»'),
  ),
  text: TaskFields.text,
  due: TaskFields.due,
  authorId: F.uuid('того, кто поставил'),
  assignee: v.pipe(
    v.strictObject({
      personId: TaskFields.assigneeId,
      how: F.picklist(
        ['assigned', 'taken'],
        'Как стал исполнителем: назначен или взял сам',
      ),
      at: F.timestamp('когда стал исполнителем'),
    }),
    v.description('Исполнитель; остаётся и у закрытой'),
  ),
  state: TaskStanding,
  closed: v.pipe(
    v.optional(
      v.strictObject({
        record: F.int('Номер записи о закрытии'),
        by: F.uuid('того, кто закрыл'),
        at: F.timestamp('закрытия'),
        reason: v.pipe(
          v.optional(TaskFields.reason),
          v.description('Почему отказались или отменили; нет — выполнена'),
        ),
      }),
    ),
    v.description('Чем закончена; нет — открыта'),
  ),
  lastRecord: F.int('Номер последней записи в истории'),
});

export type TaskState = v.InferOutput<typeof TaskState>;

/** Состояние в ответах и отказах — текст: прежний клиент прочтёт и новое. */
export const TaskStateText = v.pipe(
  v.string(),
  v.description(
    'Состояние: active — у исполнителя, done — выполнена, declined — исполнитель отказался, cancelled — отменена; могут появиться новые',
  ),
);
