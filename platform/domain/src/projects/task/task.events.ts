import { RecordFields, TextFields } from '@polis/kernel';
import { EventDef } from 'dmg-core';
import * as v from 'valibot';
import { TaskFields } from './task.state';

/** Цель, какой её звали в день записи. */
const goal = v.object({
  projectId: TaskFields.goalId,
  name: TextFields.line('Имя цели на тот день'),
});

/** Каждая запись истории задачи — событие с её содержанием; имя — вид записи. */
export const TaskEvents = EventDef.define('projects.task', {
  created: {
    label: 'Задача поставлена',
    description:
      'Член полиса поставил в нём задачу, в «Текущие» или в цель, и назначил исполнителя.',
    payload: v.object({
      ...RecordFields,
      polisId: TaskFields.polisId,
      goal: v.pipe(
        v.optional(goal),
        v.description('В какую цель поставлена; нет — в «Текущие»'),
      ),
      text: TaskFields.text,
      due: TaskFields.due,
      assigneeId: TaskFields.assigneeId,
    }),
  },
  moved: {
    label: 'Задача перемещена',
    description:
      'Автор или организатор полиса переместил задачу: в цель того же полиса или в «Текущие». Люди и срок прежние.',
    payload: v.object({
      ...RecordFields,
      goal: v.pipe(
        v.nullable(goal),
        v.description('Куда: цель; null — «Текущие»'),
      ),
      was: v.pipe(
        v.object({
          goal: v.pipe(
            v.nullable(goal),
            v.description('Откуда: цель; null — «Текущие»'),
          ),
        }),
        v.description('Что было до этой записи'),
      ),
    }),
  },
  completed: {
    label: 'Задача выполнена',
    description:
      'Исполнитель выполнил задачу, или выполненной её отметил организатор: кто — автор записи. Закрытая не открывается.',
    payload: v.object(RecordFields),
  },
  declined: {
    label: 'От задачи отказались',
    description:
      'Исполнитель отказался и сказал почему: задача закрыта и не открывается.',
    payload: v.object({ ...RecordFields, reason: TaskFields.reason }),
  },
  cancelled: {
    label: 'Задача отменена',
    description:
      'Задачу отменил автор или организатор полиса и сказал почему. Закрытая не открывается.',
    payload: v.object({ ...RecordFields, reason: TaskFields.reason }),
  },
});
