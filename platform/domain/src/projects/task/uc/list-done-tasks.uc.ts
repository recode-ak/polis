import { actionInput } from '@polis/kernel';
import { allowAll, F, UseCaseDef } from 'dmg-core';
import * as v from 'valibot';
import { GetPolisUcDef, PolisErrors } from '../../../polis/contract';
import { ProjectErrors } from '../../project/project.errors';
import { TaskArDef } from '../task.ar';
import { TaskFields, TaskState, TaskWordsFields } from '../task.state';

/** Для «Отчётности»: имена людей и полисов она ставит сама. */
export const ListDoneTasksUcDef = UseCaseDef.define({
  name: 'listDoneTasks',
  label: 'Выполненные поручения',
  description:
    'Поручения, которые люди закрыли выполненными за промежуток, со словами о сделанном: полиса или нескольких — те, что закрыты в них, цели или нескольких — из всех полисов, где они стояли, человека — где он исполнитель, во всех полисах, или названные по id — тогда и без промежутка. Отменённых, ставших целью и задач приложений нет.',
  type: 'query',
  aggregate: TaskArDef,
  callers: ['system'],
  policy: allowAll,
  input: v.pipe(
    actionInput({
      polisId: v.pipe(
        v.optional(TaskFields.polisId),
        v.description(
          'Полис, где закрыли, незнакомый — отказ; нет — названо другое',
        ),
      ),
      polisIds: v.pipe(
        v.optional(v.array(TaskFields.polisId)),
        v.description(
          'Полисы, где закрыли; незнакомый — просто без поручений; нет — названо другое',
        ),
      ),
      goalId: v.pipe(
        v.optional(TaskFields.goalId),
        v.description('Цель, незнакомая — отказ; нет — названо другое'),
      ),
      goalIds: v.pipe(
        v.optional(v.array(TaskFields.goalId)),
        v.description(
          'Цели, где бы ни закрыли; можно вместе с polisIds — тогда поручения и тех, и других, каждое один раз; незнакомая — просто без поручений; нет — названо другое',
        ),
      ),
      personId: v.pipe(
        v.optional(TaskFields.assigneeId),
        v.description(
          'Исполнитель; незнакомый — просто без поручений; нет — названо другое',
        ),
      ),
      taskIds: v.pipe(
        v.optional(v.array(TaskState.entries.uuid)),
        v.description(
          'Эти поручения; незнакомого и не выполненного в ответе просто нет; нет — названо другое',
        ),
      ),
      from: v.pipe(
        v.optional(F.timestamp('начала промежутка')),
        v.description('С какого мига закрыты, включительно; нужно без taskIds'),
      ),
      to: v.pipe(
        v.optional(F.timestamp('конца промежутка')),
        v.description(
          'До какого мига закрыты, не включая его; нужно без taskIds',
        ),
      ),
    }),
    v.check(
      ({ polisId, polisIds, goalId, goalIds, personId, taskIds }) =>
        [polisId, polisIds ?? goalIds, goalId, personId, taskIds].filter(
          Boolean,
        ).length === 1,
      'Нужно одно: polisId, goalId, personId, taskIds или polisIds с goalIds',
    ),
    v.check(
      ({ taskIds, from, to }) =>
        taskIds !== undefined || (from !== undefined && to !== undefined),
      'Нужны from и to: без них — только taskIds',
    ),
  ),
  output: v.array(
    v.object({
      taskId: TaskState.entries.uuid,
      text: TaskFields.text,
      polisId: TaskFields.polisId,
      goal: v.pipe(
        v.optional(
          v.object({
            projectId: TaskFields.goalId,
            name: F.string('Имя цели сейчас'),
          }),
        ),
        v.description('Цель, в которой задача; нет — была в «Текущих»'),
      ),
      assigneeId: v.pipe(
        v.optional(TaskFields.assigneeId),
        v.description('Исполнитель; нет — закрыли, пока никто не взял'),
      ),
      closed: v.pipe(
        v.object({
          at: F.timestamp('закрытия'),
          by: F.uuid('того, кто закрыл'),
          ...TaskWordsFields,
        }),
        v.description('Кто и когда закрыл и что сказал о сделанном'),
      ),
    }),
  ),
  errors: [PolisErrors.NOT_FOUND, ProjectErrors.NOT_FOUND],
  calls: [GetPolisUcDef],
});
