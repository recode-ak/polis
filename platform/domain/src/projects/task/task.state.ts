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
  newDue: v.pipe(
    v.optional(v.nullable(F.day('Срок'))),
    v.description(
      'Новый срок, день в виде ГГГГ-ММ-ДД; null — снять срок; нет — прежний',
    ),
  ),
  assigneeId: F.uuid('исполнителя'),
  personIds: v.array(F.uuid('человека из списка')),
  reason: TextFields.block('Причина'),
  becameId: v.pipe(
    v.optional(F.uuid('цели, которой стала задача')),
    v.description(
      'Цель, которой стала задача; нет — закрыта иначе. Самой цели может ещё не быть, если запись сорвалась: getProject ответит PROJECT_NOT_FOUND, а повтор turnIntoGoal заведёт её с этим id',
    ),
  ),
};

/** Те же тексты на входе действий: с пределом длины. */
export const TaskInputFields = {
  text: TextLimits.line(TaskFields.text),
  reason: TextLimits.block(TaskFields.reason),
};

/** Кому поручить — на входе: одно из двух, это сверяет `onlyOneWay`. */
export const TaskPeopleInput = {
  assigneeId: v.pipe(
    v.optional(TaskFields.assigneeId),
    v.description('Кого назначить исполнителем; нет — назван personIds'),
  ),
  personIds: v.pipe(
    v.optional(
      v.pipe(
        TaskFields.personIds,
        v.minLength(1, 'Нужен хотя бы один человек'),
      ),
    ),
    v.description(
      'Список вместо исполнителя: задача ждёт, кто из них возьмёт; повторы и порядок ничего не значат; нет — назван assigneeId',
    ),
  ),
};

type PeopleInput = {
  readonly assigneeId?: string | undefined;
  readonly personIds?: readonly string[] | undefined;
};

/** Проверка входа целиком: назван исполнитель или список, но не оба. */
export const onlyOneWay = <T extends PeopleInput>() =>
  v.check<T, string>(
    ({ assigneeId, personIds }) => !assigneeId !== !personIds,
    'Нужно одно из двух: assigneeId — назначить этого человека; personIds — ждать, кто из списка возьмёт',
  );

/** Открыта ли задача и чем закончена. */
const TaskStanding = F.picklist(
  ['waiting', 'active', 'done', 'declined', 'cancelled', 'became'],
  'Состояние задачи: ждёт, кто возьмёт, у исполнителя, выполнена, отказались все, кому поручали, отменена, стала целью',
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
    v.optional(
      v.strictObject({
        personId: TaskFields.assigneeId,
        how: F.picklist(
          ['assigned', 'taken'],
          'Как стал исполнителем: назначен или взял сам',
        ),
        at: F.timestamp('когда стал исполнителем'),
      }),
    ),
    v.description('Исполнитель; остаётся и у закрытой; нет — никто не взял'),
  ),
  people: v.pipe(
    v.optional(
      v.array(
        v.strictObject({
          personId: F.uuid('человека из списка'),
          declinedAt: v.pipe(
            v.optional(F.timestamp('отказа')),
            v.description('Когда отказался; нет — в силе'),
          ),
        }),
      ),
    ),
    v.description(
      'Список, кому предложили; остаётся у взятой и у закрытой; нет — назначили без списка',
    ),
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
          v.description(
            'Почему отказались или отменили; нет — выполнена или стала целью',
          ),
        ),
        projectId: TaskFields.becameId,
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
    'Состояние: waiting — ждёт, кто возьмёт из списка, active — у исполнителя, done — выполнена, declined — отказались все, кому поручали, cancelled — отменена, became — стала целью; могут появиться новые',
  ),
);
