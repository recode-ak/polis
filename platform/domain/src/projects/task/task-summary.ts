import { HappenedField, PersonVo, wordsVo } from '@polis/kernel';
import { F } from 'dmg-core';
import * as v from 'valibot';
import {
  AppTaskFields,
  AppTaskVo,
  TaskFields,
  TaskState,
  TaskStateText,
  TaskWordsFields,
} from './task.state';

/** Что о задаче говорят и сама она, и списки. */
export const TaskSummaryFields = {
  taskId: TaskState.entries.uuid,
  polis: v.pipe(
    v.object({ polisId: TaskFields.polisId, name: F.string('Имя полиса') }),
    v.description('Полис, где стоит задача'),
  ),
  goal: v.pipe(
    v.optional(
      v.object({
        projectId: TaskFields.goalId,
        name: F.string('Имя цели сейчас'),
      }),
    ),
    v.description('Цель, в которой задача; нет — в «Текущих»'),
  ),
  text: TaskFields.text,
  due: TaskFields.due,
  author: v.pipe(
    v.optional(PersonVo),
    v.description('Кто поставил; нет — поставил не человек'),
  ),
  state: TaskStateText,
  since: v.pipe(
    F.timestamp('постановки'),
    v.description(
      'День постановки; взяли её или поручили другому позже — он прежний',
    ),
  ),
  happened: HappenedField,
  app: v.pipe(
    v.optional(
      v.object({
        ...AppTaskVo.entries,
        refs: AppTaskFields.refs,
        since: v.pipe(
          F.timestamp('с которого ждёт'),
          v.description(
            'С какого мига ждёт у приложения; оно не назвало — день открытия',
          ),
        ),
        expiresAt: AppTaskFields.expiresAt,
      }),
    ),
    v.description(
      'Приложение, которое открыло задачу и одно может её изменить и закрыть; что сделать, говорят kind, key и refs; нет — поручение человека',
    ),
  ),
};

const AssigneeVo = v.object({
  person: v.pipe(PersonVo, v.description('Кто делает')),
  how: v.pipe(
    v.string(),
    v.description(
      'Как стал исполнителем: assigned — назначили, taken — взял сам; могут появиться новые',
    ),
  ),
  at: v.pipe(
    F.timestamp('когда стал исполнителем'),
    v.description(
      'Когда назначили или взял — бывает и позже постановки, since',
    ),
  ),
  left: v.pipe(
    v.boolean(),
    v.description(
      'Задача открыта, а он ушёл: больше не член полиса и не его участник; у закрытой — всегда false',
    ),
  ),
});

/** Человек из списка, кому задачу предложили. */
const ListedVo = v.object({
  person: v.pipe(PersonVo, v.description('Кому предложили')),
  left: v.pipe(
    v.boolean(),
    v.description(
      'Задача открыта, а он ушёл: больше не член полиса и не его участник; у закрытой и у задачи приложения — всегда false',
    ),
  ),
  declinedAt: v.pipe(
    v.optional(F.timestamp('отказа')),
    v.description(
      'Когда отказался; нет — в силе: пока задача ждёт, может взять',
    ),
  ),
});

const ClosedVo = v.object({
  at: F.timestamp('закрытия'),
  by: v.pipe(
    v.optional(PersonVo),
    v.description('Кто закрыл; нет — закрыл не человек'),
  ),
  reason: v.pipe(
    v.optional(wordsVo(TaskFields.reason, 'Почему закрыли')),
    v.description(
      'Почему отказались или отменили; нет — выполнена или стала целью, причины не просят, или закрыло приложение',
    ),
  ),
  projectId: TaskFields.becameId,
  happened: HappenedField,
  ...TaskWordsFields,
});

/** Задача целиком: ещё и кто делает и чем кончилась. */
export const TaskDetailFields = {
  ...TaskSummaryFields,
  assignee: v.pipe(
    v.optional(AssigneeVo),
    v.description('Исполнитель, и у закрытой; нет — никто не взял'),
  ),
  people: v.pipe(
    v.optional(v.array(ListedVo)),
    v.description(
      'Список, из которого берут, или кого зовёт приложение; остаётся у взятой и у закрытой; нет — назначили без списка',
    ),
  ),
  vacant: v.pipe(
    v.boolean(),
    v.description(
      'Открыта, а делать некому: исполнитель ушёл, или ждёт, а из не отказавшихся в полисе никого; у задачи агента и у задачи приложения — всегда false: в полисе ли люди, polis там не спрашивает',
    ),
  ),
  agent: v.pipe(
    v.optional(v.literal(true)),
    v.description(
      'Ведёт агент по поручению author, людей в задаче нет; остаётся и у закрытой; поручили людям — пропадает; нет — обычная',
    ),
  ),
  closed: v.pipe(
    v.optional(ClosedVo),
    v.description('Когда, кто и почему закрыл; нет — открыта'),
  ),
};
