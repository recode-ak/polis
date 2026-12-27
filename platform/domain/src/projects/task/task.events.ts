import { RecordFields } from '@polis/kernel';
import { EventDef } from 'dmg-core';
import * as v from 'valibot';
import { TaskFields } from './task.state';

/** Каждая запись истории задачи — событие с её содержанием; имя — вид записи. */
export const TaskEvents = EventDef.define('projects.task', {
  created: {
    label: 'Задача поставлена',
    description:
      'Член полиса поставил задачу в его «Текущие» и назначил исполнителя.',
    payload: v.object({
      ...RecordFields,
      polisId: TaskFields.polisId,
      text: TaskFields.text,
      due: TaskFields.due,
      assigneeId: TaskFields.assigneeId,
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
