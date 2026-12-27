import { PersonVo, wordsVo } from '@polis/kernel';
import { F } from 'dmg-core';
import * as v from 'valibot';
import { TaskFields, TaskState, TaskStateText } from './task.state';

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
  since: F.timestamp('постановки'),
};

const AssigneeVo = v.object({
  person: v.pipe(PersonVo, v.description('Кто делает')),
  how: v.pipe(
    v.string(),
    v.description(
      'Как стал исполнителем: assigned — назначили, taken — взял сам; могут появиться новые',
    ),
  ),
  at: F.timestamp('когда стал исполнителем'),
  left: v.pipe(
    v.boolean(),
    v.description('Ушёл: больше не член полиса и не его участник'),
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
    v.description('Почему отказались или отменили; нет — причины не называли'),
  ),
});

/** Задача целиком: ещё и кто делает и чем кончилась. */
export const TaskDetailFields = {
  ...TaskSummaryFields,
  assignee: v.pipe(
    v.optional(AssigneeVo),
    v.description('Исполнитель, и у закрытой; нет — не назначен'),
  ),
  vacant: v.pipe(
    v.boolean(),
    v.description('Открыта, а исполнителя нет или он ушёл'),
  ),
  closed: v.pipe(
    v.optional(ClosedVo),
    v.description('Когда, кто и почему закрыл; нет — открыта'),
  ),
};
