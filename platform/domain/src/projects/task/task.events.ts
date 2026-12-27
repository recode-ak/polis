import { RecordFields, TextFields } from '@polis/kernel';
import { EventDef, F } from 'dmg-core';
import * as v from 'valibot';
import { TaskFields } from './task.state';

/** Цель, какой её звали в день записи. */
const goal = v.object({
  projectId: TaskFields.goalId,
  name: TextFields.line('Имя цели на тот день'),
});

/** Кому поручили: одному или списку. */
const people = {
  assigneeId: v.pipe(
    v.optional(TaskFields.assigneeId),
    v.description('Кого назначили исполнителем; нет — назван список'),
  ),
  personIds: v.pipe(
    v.optional(TaskFields.personIds),
    v.description('Список, из которого берут; нет — назначен исполнитель'),
  ),
};

/** Каждая запись истории задачи — событие с её содержанием; имя — вид записи. */
export const TaskEvents = EventDef.define('projects.task', {
  created: {
    label: 'Задача поставлена',
    description:
      'Член полиса поставил в нём задачу, в «Текущие» или в цель, и назначил исполнителя или назвал список, из которого берут.',
    payload: v.object({
      ...RecordFields,
      polisId: TaskFields.polisId,
      goal: v.pipe(
        v.optional(goal),
        v.description('В какую цель поставлена; нет — в «Текущие»'),
      ),
      text: TaskFields.text,
      due: TaskFields.due,
      ...people,
    }),
  },
  taken: {
    label: 'Задачу взяли',
    description:
      'Человек из списка взял задачу: теперь исполнитель — автор записи.',
    payload: v.object(RecordFields),
  },
  assigned: {
    label: 'Задачу поручили заново',
    description:
      'Автор или организатор полиса назвал других людей: исполнителя или список, из которого берут. Прежние — и исполнитель, и список — сняты.',
    payload: v.object({
      ...RecordFields,
      ...people,
      reason: TaskFields.reason,
      was: v.pipe(
        v.object({
          assigneeId: v.pipe(
            v.optional(TaskFields.assigneeId),
            v.description('Кто делал; нет — никто не взял'),
          ),
          personIds: v.pipe(
            v.optional(TaskFields.personIds),
            v.description(
              'Кто из прежнего списка не отказался; нет — списка не было',
            ),
          ),
        }),
        v.description('Что было до этой записи'),
      ),
    }),
  },
  changed: {
    label: 'Задача исправлена',
    description:
      'Автор или организатор полиса изменил, что сделать, или срок: в записи — только новое. Причины не называют.',
    payload: v.object({
      ...RecordFields,
      text: v.pipe(
        v.optional(TaskFields.text),
        v.description('Что сделать теперь; нет — не меняли'),
      ),
      due: TaskFields.newDue,
      was: v.pipe(
        v.object({
          text: v.pipe(
            v.optional(TaskFields.text),
            v.description('Что было сделать; нет — не меняли'),
          ),
          due: v.pipe(
            TaskFields.newDue,
            v.description(
              'Прежний срок; null — не был назван; нет — не меняли',
            ),
          ),
        }),
        v.description('Что было до этой записи'),
      ),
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
      'Исполнитель выполнил задачу, или выполненной её отметил организатор — и ту, что никто не взял: кто — автор записи. Закрытая не открывается.',
    payload: v.object(RecordFields),
  },
  declined: {
    label: 'От задачи отказались',
    description:
      'Исполнитель или человек из списка отказался и сказал почему. Остался в списке кто-то ещё — waits: задача ждёт его; иначе она закрыта и не открывается.',
    payload: v.object({
      ...RecordFields,
      reason: TaskFields.reason,
      waits: v.pipe(
        v.optional(v.literal(true)),
        v.description('Задача ждёт остальных из списка; нет — закрыта'),
      ),
    }),
  },
  cancelled: {
    label: 'Задача отменена',
    description:
      'Задачу отменил автор или организатор полиса и сказал почему. Закрытая не открывается.',
    payload: v.object({ ...RecordFields, reason: TaskFields.reason }),
  },
  became: {
    label: 'Задача стала целью',
    description:
      'Организатор полиса сделал из задачи цель в «Текущих» того же полиса. Задача этим закрыта и не открывается; её люди в цель не переходят. Имя и результат цели — в истории самой цели, там же — из какой она задачи.',
    payload: v.object({
      ...RecordFields,
      projectId: F.uuid('цели, которой стала задача'),
    }),
  },
});
